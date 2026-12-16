import { User, ROLES } from '../models/User.js';
import { registerUser } from './auth.service.js';
import { createListing } from './listing.service.js';
import { approveClaim, submitClaim } from './claim.service.js';
import { removeListing, suspendUser } from './admin.service.js';
import { passwordSchema } from '../validators/auth.schemas.js';
import { createListingSchema } from '../validators/listing.schemas.js';
import { approveClaimSchema, submitClaimSchema } from '../validators/claim.schemas.js';
import { zodIssuesToFields } from '../middleware/validate.js';

/**
 * Demo accounts. The domain defaults to example.edu (reserved for examples, so
 * it can't belong to a real person) or uses ALLOWED_EMAIL_DOMAIN when that is set,
 * so the accounts pass the same campus check as everyone else.
 */
export const DEMO_PEOPLE = Object.freeze([
  { key: 'finder', name: 'Demo Finder', local: 'demo.finder' },
  { key: 'owner', name: 'Demo Owner', local: 'demo.owner' },
  { key: 'student', name: 'Demo Student', local: 'demo.student' },
  { key: 'spammer', name: 'Demo Spammer', local: 'demo.spammer' },
  // A moderator for the admin area. Demo only: the script refuses NODE_ENV=production.
  { key: 'moderator', name: 'Demo Moderator', local: 'demo.moderator', role: ROLES.ADMIN },
]);

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** Listings by person key. Private details exist only on FOUND items. */
const LISTINGS = [
  {
    by: 'finder',
    ref: 'phone',
    type: 'FOUND',
    title: 'Black phone in a blue case',
    description: 'Found on a table in the cafeteria after lunch. Screen is locked.',
    category: 'Electronics',
    location: 'Cafeteria',
    eventDate: daysAgo(2),
    privateDetails: 'Crack in the top-left corner of the case; lock screen shows a dog.',
  },
  {
    by: 'finder',
    ref: 'bottle',
    type: 'FOUND',
    title: 'Blue water bottle',
    description: 'Steel water bottle left on the bench by the basketball court.',
    category: 'Water Bottles',
    location: 'Sports complex',
    eventDate: daysAgo(4),
    privateDetails: 'Dent near the base and a faded sticker of a mountain.',
  },
  {
    by: 'finder',
    type: 'FOUND',
    title: 'Set of keys on a red lanyard',
    description: 'Three keys and a small torch on a red lanyard, found near the library entrance.',
    category: 'Keys',
    location: 'Library entrance',
    eventDate: daysAgo(1),
    privateDetails: 'One key has a green rubber cap; the torch has initials scratched on it.',
  },
  {
    by: 'student',
    type: 'FOUND',
    title: 'Calculus textbook',
    description: 'Hardcover calculus textbook left in lecture hall 2 after the morning class.',
    category: 'Books & Stationery',
    location: 'Lecture hall 2',
    eventDate: daysAgo(3),
    privateDetails: 'A name is written inside the front cover and chapter 4 is highlighted.',
  },
  {
    by: 'student',
    type: 'LOST',
    title: 'Grey hoodie',
    description: 'Plain grey hoodie, size M. Probably left in the computer lab on Tuesday.',
    category: 'Clothing',
    location: 'Computer lab',
    eventDate: daysAgo(5),
  },
  {
    by: 'owner',
    type: 'LOST',
    title: 'Brown leather wallet',
    description:
      'Small brown leather wallet with a student ID card inside. Lost near the bus stop.',
    category: 'Wallets & Purses',
    location: 'Main gate bus stop',
    eventDate: daysAgo(2),
  },
  {
    by: 'spammer',
    ref: 'spam',
    type: 'FOUND',
    title: 'Cheap phones for sale',
    description: 'Not a lost item. Message me to buy discounted phones and chargers.',
    category: 'Electronics',
    location: 'Main gate',
    eventDate: daysAgo(1),
    privateDetails: 'Nothing to verify, this is an advert.',
  },
];

const parse = (schema, value, label) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    const fields = zodIssuesToFields(result.error.issues);
    throw new Error(`Invalid demo ${label}: ${JSON.stringify(fields)}`);
  }
  return result.data;
};

/**
 * Fills a development database with a small, realistic data set for a demo:
 * five accounts (one a moderator, one suspended), seven listings (one
 * removed), one pending claim and one approved claim.
 * Everything goes through the real services, so it obeys the same rules and
 * writes the same activity entries as the app.
 *
 * Refuses to run if any demo account already exists, so it never changes data
 * it didn't create. The password comes from the caller (DEMO_PASSWORD) and
 * follows the registration rules; it is never printed.
 */
export async function seedDemo({ password, emailDomain }) {
  const validPassword = parse(passwordSchema, password, 'password (DEMO_PASSWORD)');
  const domain = emailDomain || 'example.edu';
  const emails = Object.fromEntries(DEMO_PEOPLE.map((p) => [p.key, `${p.local}@${domain}`]));

  const existing = await User.find({ email: { $in: Object.values(emails) } }).lean();
  if (existing.length) {
    throw new Error(
      `Demo accounts already exist (${existing.map((u) => u.email).join(', ')}). ` +
        'Use a fresh database, or delete those accounts first.',
    );
  }

  const people = {};
  for (const person of DEMO_PEOPLE) {
    people[person.key] = await registerUser({
      name: person.name,
      email: emails[person.key],
      password: validPassword,
    });
    if (person.role) {
      people[person.key] = await User.findByIdAndUpdate(
        people[person.key]._id,
        { role: person.role },
        { returnDocument: 'after' },
      );
    }
  }

  const listings = {};
  for (const { by, ref, ...body } of LISTINGS) {
    const listing = await createListing(people[by], parse(createListingSchema, body, 'listing'));
    if (ref) listings[ref] = listing;
  }

  // A pending claim for the finder to review, and one approved claim, so the
  // review panel, My claims and the contact reveal all have something to show.
  await submitClaim(
    String(listings.phone._id),
    people.owner,
    parse(
      submitClaimSchema,
      {
        identifyingDetails: 'Blue case with a crack in one corner; my dog is on the lock screen.',
        additionalInfo: 'I think I left it at lunch on the day it was found.',
      },
      'claim',
    ),
  );
  const { claim } = await submitClaim(
    String(listings.bottle._id),
    people.student,
    parse(
      submitClaimSchema,
      { identifyingDetails: 'Steel bottle with a dent at the bottom and a mountain sticker.' },
      'claim',
    ),
  );
  await approveClaim(
    String(claim._id),
    people.finder,
    parse(
      approveClaimSchema,
      { handoverInstructions: 'Collect it from the sports office, weekdays 10am to 4pm.' },
      'approval',
    ),
  );

  // Moderation: the advert is removed and its poster suspended, so the admin
  // area and Browse show both.
  await removeListing(String(listings.spam._id), people.moderator, {
    reason: 'Advert, not a lost or found item.',
  });
  await suspendUser(String(people.spammer._id), people.moderator, {
    reason: 'Posting adverts.',
  });

  return { emails: Object.values(emails), listings: LISTINGS.length, claims: 2 };
}
