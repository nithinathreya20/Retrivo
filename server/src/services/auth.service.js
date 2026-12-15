import bcrypt from 'bcrypt';
import { User, USER_STATUS } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

export const BCRYPT_COST = 12; // NFR-S1

// A real cost-12 hash of a random value, computed once. Comparing against it
// when the email is unknown makes a failed login take as long as a wrong
// password, so timing doesn't reveal which emails are registered (FR-05, R-14).
let dummyHashPromise;
function getDummyHash() {
  dummyHashPromise ??= bcrypt.hash(crypto.randomUUID(), BCRYPT_COST);
  return dummyHashPromise;
}

const INVALID_CREDENTIALS = 'Invalid email or password';

export function accountSuspendedError() {
  return new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

function isDuplicateKeyError(err) {
  return err?.code === 11000;
}

/** Creates a USER account. Input is already validated and normalized. */
export async function registerUser({ name, email, password }) {
  if (await User.exists({ email })) throw emailTakenError();
  try {
    // Role is fixed here, never taken from input (FR-06).
    return await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'USER',
    });
  } catch (err) {
    // Two simultaneous registrations: the unique index decides (NFR-D1 spirit).
    if (isDuplicateKeyError(err)) throw emailTakenError();
    throw err;
  }
}

function emailTakenError() {
  return new AppError(409, 'EMAIL_TAKEN', 'Email is already registered', {
    fields: { email: 'Email is already registered' },
  });
}

/** Returns the user on success. Every failure path runs exactly one bcrypt comparison. */
export async function authenticate({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const hash = user?.passwordHash ?? (await getDummyHash());
  const matches = await bcrypt.compare(password, hash);
  if (!user || !matches) throw AppError.unauthorized(INVALID_CREDENTIALS);
  // Checked only after the password is verified, so a suspended status is not
  // revealed to someone who doesn't know the password (FR-09).
  if (user.status === USER_STATUS.SUSPENDED) throw accountSuspendedError();
  return user;
}
