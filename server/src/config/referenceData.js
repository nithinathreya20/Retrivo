/**
 * Reference data, configured in code rather than through CRUD APIs.
 * Edit this file and restart the server to change it.
 */

/** Item categories (PRD §6). Listings must use one of these. */
export const CATEGORIES = Object.freeze([
  'Electronics',
  'ID & Cards',
  'Keys',
  'Wallets & Purses',
  'Bags',
  'Clothing',
  'Books & Stationery',
  'Accessories',
  'Water Bottles',
  'Other',
]);

/**
 * Optional campus location suggestions, e.g. 'Main Library'. Location stays
 * free text (PRD §6): these only power autocomplete in the report form.
 * Deliberately empty: add your own campus's real places here. Nothing is
 * invented for an institution we don't know.
 */
export const LOCATION_SUGGESTIONS = Object.freeze([]);
