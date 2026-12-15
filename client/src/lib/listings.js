/**
 * Listing labels and client-side checks that mirror
 * server/src/validators/listing.schemas.js (FR-62). The server validates
 * everything again; these only save a round trip.
 */
export const TYPE_LABEL = { LOST: 'Lost', FOUND: 'Found' };

export const STATUS_LABEL = {
  OPEN: 'Open',
  CLAIMED: 'Claimed',
  RECOVERED: 'Recovered',
  CLOSED: 'Closed',
  REMOVED: 'Removed by moderator',
};

/** Statuses Browse can show (FR-22). */
export const BROWSE_STATUSES = ['OPEN', 'CLAIMED', 'RECOVERED'];

export const MAX_EVENT_AGE_DAYS = 365;

/** YYYY-MM-DD in the user's own time zone. */
export function localDateString(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function earliestEventDate(today = new Date()) {
  const date = new Date(today);
  date.setDate(date.getDate() - MAX_EVENT_AGE_DAYS);
  return localDateString(date);
}

/** "2026-12-14" -> "14 Dec 2026", without time-zone shifts. */
export function formatCalendarDate(value) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value) {
  return value
    ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : '';
}

export const emptyListingForm = {
  title: '',
  description: '',
  category: '',
  location: '',
  eventDate: '',
  privateDetails: '',
};

function lengthProblem(value, label, min, max) {
  const length = value.trim().length;
  if (!length) return `${label} is required`;
  if (length < min) return `${label} must be at least ${min} characters`;
  if (length > max) return `${label} must be at most ${max} characters`;
  return null;
}

/** Highest page the server accepts (browseQuerySchema). */
export const MAX_PAGE = 10_000;

/**
 * The `page` URL parameter as a string the server accepts, or '' for page 1.
 * Anything else (`abc`, `0`, `2.5`) is ignored rather than sent, because the
 * server's 400 would show a field error with no field to fix (IM-4).
 */
export function parsePage(value) {
  if (!value || !/^[1-9]\d*$/.test(value) || Number(value) > MAX_PAGE) return '';
  return value === '1' ? '' : value;
}

/**
 * Returns { field: message } for every field that fails.
 * `savedDate` is the listing's stored date when editing: an unchanged date is
 * not re-checked against the 365-day window, which it may have left since
 * (IM-2). The server only validates fields that are sent, and edits send
 * changed fields only.
 */
export function validateListing(form, type, { today = new Date(), savedDate } = {}) {
  const errors = {};
  const check = (field, problem) => {
    if (problem) errors[field] = problem;
  };
  check('title', lengthProblem(form.title, 'Title', 3, 100));
  check('description', lengthProblem(form.description, 'Description', 10, 1000));
  if (!form.category) errors.category = 'Choose a category';
  check('location', lengthProblem(form.location, 'Location', 2, 120));

  if (!form.eventDate) errors.eventDate = 'Date is required';
  else if (savedDate && form.eventDate === savedDate) {
    // Unchanged on edit: already accepted by the server.
  } else if (form.eventDate > localDateString(today))
    errors.eventDate = 'Date cannot be in the future';
  else if (form.eventDate < earliestEventDate(today)) {
    errors.eventDate = `Date must be within the last ${MAX_EVENT_AGE_DAYS} days`;
  }

  if (type === 'FOUND') {
    check(
      'privateDetails',
      form.privateDetails.trim()
        ? lengthProblem(form.privateDetails, 'Private details', 10, 1000)
        : 'Private details are required for found items',
    );
  }
  return errors;
}

/** The request body: trimmed values, private details only for FOUND. */
export function toListingPayload(form, type) {
  const body = {
    title: form.title.trim(),
    description: form.description.trim(),
    category: form.category,
    location: form.location.trim(),
    eventDate: form.eventDate,
  };
  if (type === 'FOUND') body.privateDetails = form.privateDetails.trim();
  return body;
}

/** Only the fields that changed, for PATCH. */
export function changedFields(initial, payload) {
  return Object.fromEntries(
    Object.entries(payload).filter(([key, value]) => (initial[key] ?? '') !== value),
  );
}
