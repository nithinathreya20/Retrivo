import { z } from 'zod';
import { CATEGORIES } from '../config/referenceData.js';
import { LISTING_STATUS, LISTING_TYPES } from '../models/Listing.js';

const DAY_MS = 86_400_000;
export const MAX_EVENT_AGE_DAYS = 365; // A18
export const MAX_PAGE_SIZE = 50; // NFR-U3
export const DEFAULT_PAGE_SIZE = 12; // A14

const emptyToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const text = (label, min, max, required = `${label} is required`) =>
  z
    .string({ error: required })
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

export const titleSchema = text('Title', 3, 100);
export const descriptionSchema = text('Description', 10, 1000);
export const locationSchema = text('Location', 2, 120);
export const privateDetailsSchema = text(
  'Private details',
  10,
  1000,
  'Private details are required for found items',
);
export const categorySchema = z.enum(CATEGORIES, { error: 'Choose a category' });

/** UTC midnight of a YYYY-MM-DD calendar date. */
function utcDay(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Event date (A18): a calendar date, not in the future and not more than 365
 * days ago. "Future" allows one extra day so a user ahead of UTC (e.g. IST just
 * after midnight) can still pick their own "today". Evaluated on each request.
 */
export const eventDateSchema = z
  .string({ error: 'Date is required' })
  .pipe(z.iso.date({ error: 'Enter a valid date' }))
  .transform(utcDay)
  .refine((date) => date.getTime() <= Date.now() + DAY_MS, 'Date cannot be in the future')
  .refine(
    (date) => date.getTime() >= Date.now() - (MAX_EVENT_AGE_DAYS + 1) * DAY_MS,
    `Date must be within the last ${MAX_EVENT_AGE_DAYS} days`,
  );

const publicFields = {
  title: titleSchema,
  description: descriptionSchema,
  category: categorySchema,
  location: locationSchema,
  eventDate: eventDateSchema,
};

/**
 * Create (FR-10, FR-11). Only these keys survive parsing: status, createdBy,
 * creatorSuspended and anything else are stripped (mass assignment, R-16).
 * LOST listings have no private details, so a stray value is dropped.
 */
export const createListingSchema = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal(LISTING_TYPES.LOST), ...publicFields }),
    z.object({
      type: z.literal(LISTING_TYPES.FOUND),
      ...publicFields,
      privateDetails: privateDetailsSchema,
    }),
  ],
  { error: 'Choose lost or found' },
);

/**
 * Edit (FR-13): any subset of the editable fields. `type`, `status` and the
 * owner can't be changed and are stripped. The service rejects privateDetails
 * on a LOST listing.
 */
export const updateListingSchema = z
  .object({
    ...Object.fromEntries(Object.entries(publicFields).map(([key, s]) => [key, s.optional()])),
    privateDetails: privateDetailsSchema.optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    error: 'Change at least one field',
    path: ['_'],
  });

export const closeListingSchema = z.object({
  reason: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(500, 'Reason must be at most 500 characters').optional(),
  ),
});

const pageSchema = z.preprocess(
  emptyToUndefined,
  z.coerce
    .number({ error: 'page must be a positive whole number' })
    .int('page must be a positive whole number')
    .min(1, 'page must be a positive whole number')
    .max(10_000, 'page is too large')
    .default(1),
);

/** Values above 50 are capped rather than rejected (US-07 AC5). */
const limitSchema = z.preprocess(
  emptyToUndefined,
  z.coerce
    .number({ error: 'limit must be a positive whole number' })
    .int('limit must be a positive whole number')
    .min(1, 'limit must be a positive whole number')
    .default(DEFAULT_PAGE_SIZE)
    .transform((limit) => Math.min(limit, MAX_PAGE_SIZE)),
);

/** Statuses Browse may show (FR-22, R-9). CLOSED and REMOVED get 400. */
export const BROWSE_STATUSES = Object.freeze([
  LISTING_STATUS.OPEN,
  LISTING_STATUS.CLAIMED,
  LISTING_STATUS.RECOVERED,
]);

const optionalText = (max, label) =>
  z.preprocess(
    emptyToUndefined,
    z.string().trim().max(max, `${label} must be at most ${max} characters`).optional(),
  );

/** An optional YYYY-MM-DD filter date, as a UTC-midnight Date. */
const filterDate = (label) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .pipe(z.iso.date({ error: `${label} must be a date in YYYY-MM-DD format` }))
      .transform(utcDay)
      .optional(),
  );

/** The search, filter, sort and paging fields Browse and the admin list share. */
const searchFields = {
  q: optionalText(100, 'Search'),
  type: z.preprocess(
    emptyToUndefined,
    z.enum(Object.values(LISTING_TYPES), { error: 'type must be LOST or FOUND' }).optional(),
  ),
  category: z.preprocess(emptyToUndefined, categorySchema.optional()),
  location: optionalText(120, 'Location'),
  from: filterDate('from'),
  to: filterDate('to'),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['newest', 'oldest'], { error: 'sort must be newest or oldest' }).default('newest'),
  ),
  page: pageSchema,
  limit: limitSchema,
};

const dateRangeInOrder = [
  (query) => !query.from || !query.to || query.from <= query.to,
  { path: ['to'], error: 'to must be on or after from' },
];

/**
 * Browse query. Every value must be a single string: `?type[$ne]=x` or a
 * repeated key arrives as an object or array and fails here (NFR-S8).
 * `from`/`to` (FR-24) filter on the event date, both inclusive.
 */
export const browseQuerySchema = z
  .object({
    ...searchFields,
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum(BROWSE_STATUSES, { error: `status must be one of ${BROWSE_STATUSES.join(', ')}` })
        .default(LISTING_STATUS.OPEN),
    ),
  })
  .refine(...dateRangeInOrder);

const ALL_STATUSES = Object.values(LISTING_STATUS);

/**
 * The admin list (FR-50): the same search and filters as Browse, and any status
 * including CLOSED and REMOVED. No status means every status.
 */
export const adminListingsQuerySchema = z
  .object({
    ...searchFields,
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum(ALL_STATUSES, { error: `status must be one of ${ALL_STATUSES.join(', ')}` })
        .optional(),
    ),
  })
  .refine(...dateRangeInOrder);

/** Admin removal (FR-51): the reason is required. */
export const removeListingSchema = z.object({
  reason: z
    .string({ error: 'Reason is required' })
    .trim()
    .min(3, 'Reason must be at least 3 characters')
    .max(500, 'Reason must be at most 500 characters'),
});

export const mineQuerySchema = z.object({ page: pageSchema, limit: limitSchema });

/** Admin user list (FR-56): search by name or email, paged. */
export const adminUsersQuerySchema = z.object({
  q: optionalText(100, 'Search'),
  page: pageSchema,
  limit: limitSchema,
});
