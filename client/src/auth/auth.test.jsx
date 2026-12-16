import { describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../lib/api.js';
import { jsonResponse, meAs, mockApi, renderApp, users, openAccountMenu } from '../test/utils.jsx';

describe('session restore on startup (FR-04)', () => {
  it('does not sign the user out when the server cannot be reached, and retries (AU-7)', async () => {
    let reachable = false;
    mockApi({
      'GET /api/auth/me': () => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return jsonResponse(200, { data: { user: users.user } });
      },
    });
    const { router } = renderApp('/browse');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
    expect(router.state.location.pathname).toBe('/browse');

    reachable = true;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Browse listings' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/browse');
  });

  it('shows "temporarily unavailable" for a 503 on the session check, not the login page', async () => {
    mockApi({
      'GET /api/auth/me': () =>
        jsonResponse(503, {
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Retrivo is temporarily unavailable.' },
        }),
    });
    const { router } = renderApp('/browse');

    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(router.state.location.pathname).toBe('/browse');
  });

  it('treats a suspended account on the session check as signed out', async () => {
    mockApi({
      'GET /api/auth/me': () =>
        jsonResponse(403, { error: { code: 'ACCOUNT_SUSPENDED', message: 'Suspended' } }),
    });
    const { router } = renderApp('/browse');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('shows a loading state, not a redirect, while /auth/me is pending', async () => {
    let resolveMe;
    mockApi({ 'GET /api/auth/me': () => new Promise((resolve) => (resolveMe = resolve)) });
    const { router } = renderApp('/browse');

    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
    expect(router.state.location.pathname).toBe('/browse');

    await act(async () => resolveMe(jsonResponse(200, { data: { user: users.user } })));
    expect(await screen.findByRole('heading', { name: 'Browse listings' })).toBeInTheDocument();
    expect(screen.getByTestId('nav-user')).toHaveTextContent('Alice Student');
  });

  it('restores the session from the cookie: no token is read from or written to storage', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');

    expect(await screen.findByRole('heading', { name: 'Browse listings' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('protected routes (FR-60)', () => {
  it('sends a signed-out visitor to /login with the page they wanted as `next`', async () => {
    mockApi({ 'GET /api/auth/me': meAs(null) });
    const { router } = renderApp('/browse?q=keys');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/browse?q=keys');
  });

  it('shows "Not available" to a USER on an admin page, without logging them out', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/admin');

    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
    await openAccountMenu();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('lets an ADMIN open the admin page', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/admin');
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeInTheDocument();
  });

  it('redirects a signed-in user away from /login', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/login');
    await waitFor(() => expect(router.state.location.pathname).toBe('/browse'));
  });
});

describe('role-aware navigation', () => {
  it('has no landing page: / opens the login page, or Browse when signed in', async () => {
    mockApi({ 'GET /api/auth/me': meAs(null) });
    const { router, unmount } = renderApp('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    unmount();

    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const signedIn = renderApp('/');
    await waitFor(() => expect(signedIn.router.state.location.pathname).toBe('/browse'));
  });

  it('shows login and register full-page, without the app header and footer', async () => {
    mockApi({ 'GET /api/auth/me': meAs(null) });
    const { unmount } = renderApp('/login');
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('button', { name: 'Log in' }),
    );
    expect(
      within(screen.getByRole('complementary', { name: 'About Retrivo' })).getByRole('heading', {
        name: /Lost something on campus/,
      }),
    ).toBeInTheDocument();
    unmount();

    renderApp('/register');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    // The form's own link leads to login.
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows Log in and Register in the header to visitors on other pages', async () => {
    mockApi({ 'GET /api/auth/me': meAs(null) });
    renderApp('/no-such-page');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(nav).findByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Register' })).toBeInTheDocument();
  });

  it('shows the Admin link only to admins', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { unmount } = renderApp('/browse');
    await screen.findByRole('link', { name: 'Browse' });
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    unmount();

    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/browse');
    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });
});

describe('login form', () => {
  it('validates on the client and sends nothing when fields are empty', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(null) });
    renderApp('/login');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the startup /auth/me
  });

  it('shows the generic server error for wrong credentials', async () => {
    mockApi({
      'GET /api/auth/me': meAs(null),
      'POST /api/auth/login': () =>
        jsonResponse(401, {
          error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
        }),
    });
    const { router } = renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'alice@example.edu');
    await user.type(screen.getByLabelText('Password'), 'wrong-pass-1');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(router.state.location.pathname).toBe('/login');
  });

  it('disables the button while submitting, then goes to `next` on success', async () => {
    let resolveLogin;
    mockApi({
      'GET /api/auth/me': meAs(null),
      'POST /api/auth/login': () => new Promise((resolve) => (resolveLogin = resolve)),
    });
    const { router } = renderApp('/login?next=%2Fadmin');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'admin@example.edu');
    await user.type(screen.getByLabelText('Password'), 'admin-pass-123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByRole('button', { name: 'Logging in…' })).toBeDisabled();
    await act(async () => resolveLogin(jsonResponse(200, { data: { user: users.admin } })));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });

  it('never follows an off-site `next` after login', async () => {
    mockApi({
      'GET /api/auth/me': meAs(null),
      'POST /api/auth/login': () => jsonResponse(200, { data: { user: users.user } }),
    });
    const { router } = renderApp('/login?next=%2F%2Fevil.example');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'alice@example.edu');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-1');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/browse'));
  });
});

describe('register form', () => {
  it('checks password rules before calling the server', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(null) });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Full name'), 'Alice Student');
    await user.type(screen.getByLabelText('Email'), 'alice@example.edu');
    await user.type(screen.getByLabelText('Password'), 'onlyletters');
    await user.type(screen.getByLabelText('Confirm password'), 'onlyletters');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Password must contain a number')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the server field error for a taken email, and never sends a role', async () => {
    let sentBody;
    mockApi({
      'GET /api/auth/me': meAs(null),
      'POST /api/auth/register': (body) => {
        sentBody = body;
        return jsonResponse(409, {
          error: {
            code: 'EMAIL_TAKEN',
            message: 'Email is already registered',
            details: { fields: { email: 'Email is already registered' } },
          },
        });
      },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Full name'), 'Alice Student');
    await user.type(screen.getByLabelText('Email'), 'alice@example.edu');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-1');
    await user.type(screen.getByLabelText('Confirm password'), 'correct-horse-1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Email is already registered')).toBeInTheDocument();
    expect(sentBody).toEqual({
      name: 'Alice Student',
      email: 'alice@example.edu',
      password: 'correct-horse-1',
    });
  });
});

describe('logout and ended sessions (FR-65, R-8)', () => {
  it('logs out through the API and returns to the landing page', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/auth/logout': () => jsonResponse(204),
    });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await openAccountMenu();
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('stays logged in and shows an error when the logout request fails (AU-2)', async () => {
    let attempts = 0;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/auth/logout': () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('Failed to fetch');
        return jsonResponse(204);
      },
    });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await openAccountMenu();
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/still logged in/);
    expect(router.state.location.pathname).toBe('/browse');
    expect(screen.getByTestId('nav-user')).toHaveTextContent('Alice Student');

    // Retrying once the server answers logs out normally.
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
  });

  it('stays logged in when the server rejects the logout (e.g. 403 BAD_ORIGIN)', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/auth/logout': () =>
        jsonResponse(403, { error: { code: 'BAD_ORIGIN', message: 'Bad origin' } }),
    });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await openAccountMenu();
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Logout failed/);
    expect(router.state.location.pathname).toBe('/browse');
  });

  it('treats a 401 from logout as already logged out', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/auth/logout': () =>
        jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
    });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await openAccountMenu();
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('ends the session and explains why when any call returns ACCOUNT_SUSPENDED', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/anything': () =>
        jsonResponse(403, { error: { code: 'ACCOUNT_SUSPENDED', message: 'Suspended' } }),
    });
    const { router } = renderApp('/browse');
    await screen.findByRole('heading', { name: 'Browse listings' });

    await act(async () => {
      await api.get('/anything').catch(() => {});
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.getByText('Your account has been suspended.')).toBeInTheDocument();
  });

  it('does not log the user out on a plain 403 FORBIDDEN', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/anything': () => jsonResponse(403, { error: { code: 'FORBIDDEN', message: 'No' } }),
    });
    const { router } = renderApp('/browse');
    await screen.findByRole('heading', { name: 'Browse listings' });

    await act(async () => {
      await api.get('/anything').catch(() => {});
    });
    expect(router.state.location.pathname).toBe('/browse');
  });
});
