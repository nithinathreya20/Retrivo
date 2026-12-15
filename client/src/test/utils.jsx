import { vi } from 'vitest';
import { render } from '@testing-library/react';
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

/**
 * Stubs fetch with a map of "METHOD /path" -> handler(request body) returning
 * a Response, or a Promise for one. Unknown calls fail the test loudly.
 */
export function mockApi(handlers) {
  const fetchMock = vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`Unexpected request: ${key}`);
    return handler(init.body ? JSON.parse(init.body) : undefined);
  });
  vi.stubGlobal('fetch', fetchMock);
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
