import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsonResponse, meAs, mockApi, renderApp, users, openAccountMenu } from '../test/utils.jsx';
import { localDateString } from '../lib/listings.js';

// Integration, edge-case and keyboard checks added in the QA pass (Phase 5).

const listing = {
  id: '65a000000000000000000001',
  type: 'FOUND',
  title: 'Black phone',
  description: 'Black phone found near the cafeteria',
  category: 'Electronics',
  location: 'Cafeteria',
  eventDate: '2026-12-14',
  status: 'OPEN',
  createdAt: '2026-12-14T10:00:00.000Z',
};
const URL = `/api/listings/${listing.id}`;
const pendingClaim = {
  id: 'c1',
  status: 'PENDING',
  identifyingDetails: 'Blue case with a crack in the top-left corner',
  additionalInfo: null,
  rejectionNote: null,
  createdAt: '2026-12-15T09:00:00.000Z',
  decidedAt: null,
};

function ownerHandlers() {
  return {
    'GET /api/auth/me': meAs(users.user),
    [`GET ${URL}`]: () =>
      jsonResponse(200, {
        data: {
          listing: { ...listing, claimCount: 1, pendingClaimCount: 1 },
          viewer: { isOwner: true, myClaim: null },
        },
      }),
    [`GET ${URL}/private`]: () =>
      jsonResponse(200, { data: { privateDetails: 'Cat sticker on the back' } }),
    [`GET ${URL}/claims`]: () =>
      jsonResponse(200, {
        data: {
          listing: { id: listing.id, status: 'OPEN', type: 'FOUND' },
          privateDetails: 'Cat sticker on the back',
          claims: [pendingClaim],
        },
      }),
  };
}

const postCount = (fetchMock, path) =>
  fetchMock.mock.calls.filter(([url, init = {}]) => init.method === 'POST' && url === path).length;

describe('keyboard focus', () => {
  it('"Review" from Claims to review lands on the claims section (#claims)', async () => {
    mockApi(ownerHandlers());
    renderApp(`/listings/${listing.id}#claims`);

    const heading = await screen.findByRole('heading', { name: 'Claims' });
    await screen.findByText(pendingClaim.identifyingDetails);
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('does not move focus to the claims without the #claims link', async () => {
    mockApi(ownerHandlers());
    renderApp(`/listings/${listing.id}`);

    await screen.findByText(pendingClaim.identifyingDetails);
    expect(screen.getByRole('heading', { name: 'Claims' })).not.toHaveFocus();
  });

  it('moves focus into a confirmation when it replaces the button that opened it', async () => {
    mockApi(ownerHandlers());
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'Approve claim 1' }));
    expect(screen.getByRole('heading', { name: 'Approve this claim?' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Close listing' }));
    expect(screen.getByRole('heading', { name: 'Close this listing?' })).toHaveFocus();
  });

  it('moves focus into the claim form when it opens', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: () =>
        jsonResponse(200, { data: { listing, viewer: { isOwner: false, myClaim: null } } }),
    });
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'This is mine. Claim it' }));
    expect(screen.getByRole('heading', { name: 'Claim this item' })).toHaveFocus();
  });

  it('switches Lost/Found with the arrow keys, with one Tab stop for the group', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const user = userEvent.setup();
    renderApp('/listings/new?type=FOUND');

    await screen.findByLabelText('Private details');
    const found = screen.getByRole('radio', { name: 'I found something' });
    const lost = screen.getByRole('radio', { name: 'I lost something' });
    expect(found).toHaveAttribute('tabindex', '0');
    expect(lost).toHaveAttribute('tabindex', '-1');

    found.focus();
    await user.keyboard('{ArrowLeft}');
    expect(lost).toHaveFocus();
    expect(lost).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByLabelText('Private details')).not.toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(found).toHaveFocus();
    expect(screen.getByLabelText('Private details')).toBeInTheDocument();
  });

  it('offers a skip link to the main content', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');
    const skip = await screen.findByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveAttribute('href', '#main');
    expect(document.getElementById('main')).toBeInTheDocument();
  });
});

describe('duplicate submissions', () => {
  it('a double click on "Report found item" creates one listing', async () => {
    let release;
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/listings': () =>
        new Promise((resolve) => {
          release = () =>
            resolve(jsonResponse(201, { data: { listing: { ...listing, id: 'new-id' } } }));
        }),
      'GET /api/listings/new-id': () =>
        jsonResponse(200, {
          data: {
            listing: { ...listing, id: 'new-id' },
            viewer: { isOwner: false, myClaim: null },
          },
        }),
    });
    const user = userEvent.setup();
    renderApp('/listings/new?type=FOUND');

    await user.type(await screen.findByLabelText('Title'), 'Black phone');
    await user.selectOptions(screen.getByLabelText('Category'), 'Electronics');
    await user.type(screen.getByLabelText('Description'), 'Black phone near the cafeteria');
    await user.type(screen.getByLabelText('Location'), 'Cafeteria');
    await user.type(screen.getByLabelText('Date found'), localDateString());
    await user.type(screen.getByLabelText('Private details'), 'Cat sticker on the back');
    await user.dblClick(screen.getByRole('button', { name: 'Report found item' }));
    await user.click(screen.getByRole('button', { name: 'Reporting…' }));

    expect(postCount(fetchMock, '/api/listings')).toBe(1);
    release();
    await screen.findByRole('heading', { name: 'Black phone' });
    expect(postCount(fetchMock, '/api/listings')).toBe(1);
  });

  it('a double click on "Log in" sends one login request', async () => {
    let release;
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(null),
      'POST /api/auth/login': () =>
        new Promise((resolve) => {
          release = () => resolve(jsonResponse(200, { data: { user: users.user } }));
        }),
    });
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'alice@example.edu');
    await user.type(screen.getByLabelText('Password'), 'correct horse 1');
    await user.dblClick(screen.getByRole('button', { name: 'Log in' }));

    expect(postCount(fetchMock, '/api/auth/login')).toBe(1);
    release();
    await screen.findByRole('heading', { name: 'Browse listings' });
  });
});

describe('errors from the network and the server', () => {
  it('sends the user to log in, with a notice, when the session expires mid-use', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () =>
        jsonResponse(401, {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Your session has expired. Please log in again.',
          },
        }),
    });
    const { router } = renderApp('/browse?type=FOUND');

    expect(
      await screen.findByText('Your session has ended. Please log in again.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    // After logging in again the user returns to the page they were on.
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/browse?type=FOUND')}`);
  });

  it('shows a plain message and a retry when the server cannot be reached', async () => {
    let online = false;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () => {
        if (!online) throw new TypeError('Failed to fetch');
        return jsonResponse(200, {
          data: { items: [], page: 1, limit: 12, total: 0, totalPages: 0 },
        });
      },
    });
    const user = userEvent.setup();
    renderApp('/browse');

    expect(
      await screen.findByText('Could not reach the server. Check your connection.'),
    ).toBeInTheDocument();
    online = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument();
  });

  it("shows the server's message when the database is down (503)", async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () =>
        jsonResponse(503, {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Retrivo is temporarily unavailable. Please try again in a moment.',
          },
        }),
    });
    renderApp('/browse');

    expect(
      await screen.findByText('Retrivo is temporarily unavailable. Please try again in a moment.'),
    ).toBeInTheDocument();
    // A 503 is not a session problem: the user stays signed in.
    await openAccountMenu();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('the dev status check reports a database outage from the 503 health check', async () => {
    mockApi({
      'GET /api/auth/me': meAs(null),
      'GET /api/health': () =>
        jsonResponse(503, {
          error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not connected' },
        }),
    });
    renderApp('/');
    expect(
      await screen.findByText('Dev check: API reachable, database disconnected'),
    ).toBeInTheDocument();
  });
});

describe('Browse filters applied together', () => {
  it('keeps both filters when two change before the page re-renders', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse');
    const type = await screen.findByLabelText('Type');
    const category = screen.getByLabelText('Category');
    await screen.findByRole('option', { name: 'Electronics' });

    // One act() = no re-render between the two changes, which is what happens
    // when they land in the same frame (or a select change meets the debounced
    // keyword write). Each must build on the other, not on the last render.
    act(() => {
      fireEvent.change(type, { target: { value: 'FOUND' } });
      fireEvent.change(category, { target: { value: 'Electronics' } });
    });

    await waitFor(() => {
      const params = new URLSearchParams(router.state.location.search);
      expect(params.get('type')).toBe('FOUND');
      expect(params.get('category')).toBe('Electronics');
    });
  });
});
