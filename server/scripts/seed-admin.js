/**
 * Creates (or with --force, resets) the administrator account from
 * ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in server/.env.
 *
 *   npm run seed:admin              # refuses if the email already exists
 *   npm run seed:admin -- --force   # resets that account as an ACTIVE ADMIN
 *
 * There is no HTTP endpoint for this: creating an admin needs shell access to
 * the server and its database credentials (FR-07). The password is never printed.
 */
import { connectDB, disconnectDB } from '../src/db/connect.js';
import { seedAdmin } from '../src/services/adminSeed.service.js';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env.');

  await connectDB(uri);
  try {
    const { action, email } = await seedAdmin({
      name: process.env.ADMIN_NAME,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
      force: process.argv.includes('--force'),
    });
    console.log(`Admin account ${action}: ${email}`);
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(`seed:admin failed: ${err.message}`);
  process.exit(1);
});
