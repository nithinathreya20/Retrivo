import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import AuthProvider from '../auth/AuthProvider.jsx';
import { routes } from '../routes.jsx';

export function jsonResponse(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });
}

export const users = {
  user: { id: 'u1', name: 'Alice Student', email: 'alice@example.edu', role: 'USER' },
  admin: { id: 'a1', name: 'Ada Admin', email: 'admin@example.edu', role: 'ADMIN' },
};

export const CATEGORIES = ['Electronics', 'Keys', 'Bags', 'Water Bottles', 'Other'];

export function listingPage(items = [], { page = 1, limit = 12, total = items.length } = {}) {
  return { data: { items, page, limit, total, totalPages: Math.ceil(total / limit) } };
}

/**
 * Responses every page may need. Tests override them by passing the same key.
 * "GET /api/listings" also answers browse requests with any query string.
 */
const DEFAULT_HANDLERS = {
  'GET /api/reference': () =>
    jsonResponse(200, { data: { categories: CATEGORIES, locationSuggestions: [] } }),
  'GET /api/listings': () => jsonResponse(200, listingPage()),
  'GET /api/admin/listings': () => jsonResponse(200, listingPage()),
  'GET /api/admin/activity': () => jsonResponse(200, listingPage()),
  'GET /api/admin/overview': () => jsonResponse(200, { data: { listings: {}, claims: {} } }),
};

/**
 * Stubs fetch with a map of "METHOD /path" -> handler(request body, url)
 * returning a Response, or a Promise for one. A key without a query string
 * also matches requests with one. Unknown calls fail the test loudly.
 */
export function mockApi(handlers) {
  const all = { ...DEFAULT_HANDLERS, ...handlers };
  const fetchMock = vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`;
    // Activity lists (My activity, listing timelines) default to empty.
    const handler =
      all[key] ??
      all[key.split('?')[0]] ??
      (/^GET \/api\/(activity\/mine|listings\/[^/]+\/activity)$/.test(key.split('?')[0])
        ? () => jsonResponse(200, listingPage())
        : undefined);
    if (!handler) throw new Error(`Unexpected request: ${key}`);
    return handler(init.body ? JSON.parse(init.body) : undefined, url);
  });
  // Header badge calls happen on every page, and the login page's dev-only
  // health check on every visit. Unless a test handles them itself, answer
  // them here ("nothing new", "connected") so they don't show up in fetchMock.calls.
  const handles = (path) => Object.keys(handlers).some((key) => key.includes(path));
  const handlesNotifications = handles('/api/notifications');
  const handlesHealth = handles('/api/health');
  vi.stubGlobal('fetch', (url, init = {}) => {
    if (!handlesNotifications && url.startsWith('/api/notifications')) {
      return Promise.resolve(
        init.method === 'POST' ? jsonResponse(204) : jsonResponse(200, { data: {} }),
      );
    }
    if (!handlesHealth && url === '/api/health') {
      return Promise.resolve(jsonResponse(200, { status: 'ok', database: 'connected' }));
    }
    return fetchMock(url, init);
  });
  return fetchMock;
}

export function meAs(user) {
  return () =>
    user
      ? jsonResponse(200, { data: { user } })
      : jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
}

/** Renders the real route table at `path` inside the real AuthProvider. */
export function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const utils = render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return { ...utils, router };
}

/**
 * Opens the header's account menu (My listings, Claims to review, My claims,
 * My activity, Log out), waiting for it to appear. Does nothing if it's open.
 */
export async function openAccountMenu() {
  const button = await screen.findByRole('button', { name: /^Account menu/ });
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  return button;
}
