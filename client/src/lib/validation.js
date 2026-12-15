/**
 * Client-side checks that mirror server/src/validators/auth.schemas.js (FR-62).
 * They only save a round trip: the server validates everything again.
 * Each function returns { field: message } for the fields that fail.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function passwordProblem(password) {
  if (!password) return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (new TextEncoder().encode(password).length > 72) return 'Password is too long';
  if (!/[A-Za-z]/.test(password)) return 'Password must contain a letter';
  if (!/\d/.test(password)) return 'Password must contain a number';
  return null;
}

export function validateLogin({ email, password }) {
  const errors = {};
  if (!email.trim()) errors.email = 'Email is required';
  if (!password) errors.password = 'Password is required';
  return errors;
}

export function validateRegister({ name, email, password, confirmPassword }) {
  const errors = {};
  const trimmedName = name.trim();
  if (!trimmedName) errors.name = 'Full name is required';
  else if (trimmedName.length < 2) errors.name = 'Name must be at least 2 characters';
  else if (trimmedName.length > 60) errors.name = 'Name must be at most 60 characters';

  if (!email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';

  const problem = passwordProblem(password);
  if (problem) errors.password = problem;
  else if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

/**
 * Only same-site paths are allowed as a post-login destination, so a crafted
 * link like /login?next=https://evil.example can't redirect off the site.
 */
export function safeNextPath(value, fallback = '/browse') {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
  return value;
}
