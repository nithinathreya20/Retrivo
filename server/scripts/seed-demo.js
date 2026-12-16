/**
 * Adds demo data to the database in server/.env: five accounts (one moderator,
 * one suspended), seven listings (one removed), one pending and one approved claim. For local demos only.
 *
 *   DEMO_PASSWORD='...' npm run seed:demo -w server
 *
 * The password (registration rules apply) is used for all five accounts and
 * is never printed. The script refuses to run if the demo accounts exist.
 */
import { connectDB, disconnectDB, ensureIndexes } from '../src/db/connect.js';
import { seedDemo } from '../src/services/demoSeed.service.js';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env.');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to add demo data with NODE_ENV=production.');
  }

  await connectDB(uri);
  try {
    await ensureIndexes();
    const result = await seedDemo({
      password: process.env.DEMO_PASSWORD,
      emailDomain: process.env.ALLOWED_EMAIL_DOMAIN,
    });
    console.log(
      `Demo data added: ${result.listings} listings, ${result.claims} claims.\n` +
        `Accounts (password = DEMO_PASSWORD): ${result.emails.join(', ')}`,
    );
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(`seed:demo failed: ${err.message}`);
  process.exit(1);
});
