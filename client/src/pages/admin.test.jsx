import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsonResponse, listingPage, meAs, mockApi, renderApp, users } from '../test/utils.jsx';

const ID = '65a000000000000000000001';

const summary = (overrides = {}) => ({
  id: ID,
  type: 'FOUND',
  title: 'Black phone',
  category: 'Electronics',
  location: 'Cafeteria',
  eventDate: '2026-12-10',
  status: 'OPEN',
  pendingClaimCount: 2,
  createdAt: '2026-12-10T10:00:00.000Z',
  ...overrides,
});

const detail = (listingOverrides = {}) => ({
  data: {
    listing: {
      ...summary(),
      description: 'Black phone found near the cafeteria',
      updatedAt: '2026-12-10T10:00:00.000Z',
      claimCount: 3,
      closedReason: null,
      closedAt: null,
      removedReason: null,
      removedAt: null,
      creator: { id: 'u9', name: 'Finn Finder', email: 'finn@example.edu' },
      ...listingOverrides,
    },
    claims: [
      {
        id: 'c1',
        status: 'PENDING',
        createdAt: '2026-12-11T10:00:00.000Z',
        updatedAt: '2026-12-11T10:00:00.000Z',
        decidedAt: null,
        claimant: { id: 'u2', name: 'Cara Claimant', email: 'cara@example.edu' },
      },
      {
        id: 'c2',
        status: 'REJECTED',
        createdAt: '2026-12-11T11:00:00.000Z',
        updatedAt: '2026-12-12T09:00:00.000Z',
        decidedAt: '2026-12-12T09:00:00.000Z',
        claimant: { id: 'u3', name: 'Dan Doubtful', email: 'dan@example.edu' },
      },
    ],
  },
});

const adminUrls = (fetchMock) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/admin'));

describe('admin listings tab (FR-50)', () => {
  it('lists listings of every status with badges and links to the admin detail', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/listings': () =>
        jsonResponse(
          200,
          listingPage([
            summary(),
            summary({
              id: '65a000000000000000000002',
              title: 'Spam',
              status: 'REMOVED',
              pendingClaimCount: 0,
            }),
          ]),
        ),
    });
    renderApp('/admin');

    const list = await screen.findByRole('list');
    expect(within(list).getByText('Removed by moderator')).toBeInTheDocument();
    expect(within(list).getByText('2 pending claims', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Black phone' })).toHaveAttribute(
      'href',
      `/admin/listings/${ID}`,
    );
    expect(screen.getByText('2 listings')).toBeInTheDocument();
  });

  it('asks for every status by default and filters by any status, including Removed', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    const { router } = renderApp('/admin');
    const user = userEvent.setup();

    await screen.findByText('No listings match.');
    expect(adminUrls(fetchMock).filter((url) => url.includes('/listings'))).toEqual([
      '/api/admin/listings',
    ]);
    const status = screen.getByLabelText('Status');
    expect(
      within(status)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Any status', 'Open', 'Claimed', 'Recovered', 'Closed', 'Removed by moderator']);

    await user.selectOptions(status, 'REMOVED');
    expect(router.state.location.search).toBe('?status=REMOVED');
    await waitFor(() =>
      expect(adminUrls(fetchMock)).toContain('/api/admin/listings?status=REMOVED'),
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
  });

  it('debounces the keyword like Browse', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/admin');
    const user = userEvent.setup();
    await screen.findByText('No listings match.');

    await user.type(screen.getByLabelText('Keyword'), 'phone');
    await waitFor(() => expect(adminUrls(fetchMock)).toContain('/api/admin/listings?q=phone'));
    expect(adminUrls(fetchMock).filter((url) => url.includes('q='))).toEqual([
      '/api/admin/listings?q=phone',
    ]);
  });

  it('shows an error with a retry', async () => {
    let fail = true;
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/listings': () =>
        fail
          ? jsonResponse(500, {
              error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
            })
          : jsonResponse(200, listingPage([summary()])),
    });
    renderApp('/admin');

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    fail = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Black phone' })).toBeInTheDocument();
  });
});

describe('admin activity tab (FR-52)', () => {
  it('is reached from the tab and shows who did what, with the cause', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/activity': () =>
        jsonResponse(
          200,
          listingPage([
            {
              id: 'e1',
              action: 'LISTING_REMOVED',
              createdAt: '2026-12-12T10:00:00.000Z',
              actor: { id: 'a1', name: 'Ada Admin', role: 'ADMIN' },
              listingId: ID,
              claimId: null,
              targetUser: null,
              listingTitle: 'Black phone',
              listingType: 'FOUND',
              changedFields: null,
              cause: null,
            },
            {
              id: 'e2',
              action: 'CLAIM_CANCELLED',
              createdAt: '2026-12-12T10:00:00.000Z',
              actor: { id: 'a1', name: 'Ada Admin', role: 'ADMIN' },
              listingId: ID,
              claimId: 'c1',
              targetUser: null,
              listingTitle: 'Black phone',
              listingType: 'FOUND',
              changedFields: null,
              cause: 'LISTING_REMOVED',
            },
          ]),
        ),
    });
    const { router } = renderApp('/admin');
    const user = userEvent.setup();

    await screen.findByText('No listings match.');
    expect(screen.getByRole('link', { name: 'Listings' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: 'Activity' }));
    expect(router.state.location.pathname).toBe('/admin/activity');
    expect(screen.getByRole('link', { name: 'Activity' })).toHaveAttribute('aria-current', 'page');

    const entries = await screen.findAllByRole('listitem');
    expect(entries[0]).toHaveTextContent('Ada Admin (admin) removed listing Black phone');
    expect(entries[1]).toHaveTextContent('because the listing was removed by a moderator');
  });

  it('shows an empty state', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/admin/activity');
    expect(await screen.findByText('No activity yet.')).toBeInTheDocument();
  });
});

describe('admin listing detail and removal (FR-51, FR-55)', () => {
  it('shows the creator and each claim with status and claimant, and no claim text', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      [`GET /api/admin/listings/${ID}`]: () => jsonResponse(200, detail()),
    });
    renderApp(`/admin/listings/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Black phone' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'finn@example.edu' })).toBeInTheDocument();
    expect(screen.getByText('Cara Claimant')).toBeInTheDocument();
    expect(screen.getByText('Claim pending')).toBeInTheDocument();
    expect(screen.getByText('Claim rejected')).toBeInTheDocument();
    expect(screen.getByText(/not available to moderators/)).toBeInTheDocument();
  });

  it('requires a reason, then removes in one request and shows the removed state', async () => {
    let removed = false;
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.admin),
      [`GET /api/admin/listings/${ID}`]: () =>
        jsonResponse(
          200,
          detail(
            removed
              ? {
                  status: 'REMOVED',
                  removedReason: 'Spam listing',
                  removedAt: '2026-12-13T10:00:00.000Z',
                  pendingClaimCount: 0,
                }
              : {},
          ),
        ),
      [`POST /api/admin/listings/${ID}/remove`]: () => {
        removed = true;
        return jsonResponse(200, detail({ status: 'REMOVED' }));
      },
    });
    renderApp(`/admin/listings/${ID}`);
    const user = userEvent.setup();

    // Keyboard only: Tab to the button and press Enter.
    await screen.findByRole('heading', { name: 'Black phone' });
    const removeButton = screen.getByRole('button', { name: 'Remove listing' });
    removeButton.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Remove this listing?' })).toHaveFocus();
    expect(screen.getByText(/2 pending claims will be cancelled/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove listing' }));
    expect(await screen.findByText('Give a reason for removing this listing')).toBeInTheDocument();
    const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts()).toHaveLength(0);

    await user.type(screen.getByLabelText(/Reason/), '  Spam listing ');
    await user.dblClick(screen.getByRole('button', { name: 'Remove listing' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Listing removed');
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0][1].body)).toEqual({ reason: 'Spam listing' });
    expect(await screen.findByText('Removed by moderator')).toBeInTheDocument();
    expect(screen.getByText(/Spam listing/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove listing' })).not.toBeInTheDocument();
  });

  it('shows the server message when the listing was already removed (409)', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      [`GET /api/admin/listings/${ID}`]: () => jsonResponse(200, detail()),
      [`POST /api/admin/listings/${ID}/remove`]: () =>
        jsonResponse(409, {
          error: { code: 'CONFLICT', message: 'This listing has already been removed' },
        }),
    });
    renderApp(`/admin/listings/${ID}`);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Remove listing' }));
    await user.type(screen.getByLabelText(/Reason/), 'Spam listing');
    await user.click(screen.getByRole('button', { name: 'Remove listing' }));
    expect(await screen.findByText('This listing has already been removed')).toBeInTheDocument();
    // Still open, so the admin can cancel.
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('shows the 404 page for a missing listing', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      [`GET /api/admin/listings/${ID}`]: () =>
        jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Listing not found' } }),
    });
    renderApp(`/admin/listings/${ID}`);
    expect(await screen.findByRole('heading', { name: /not found/i })).toBeInTheDocument();
  });

  it('is not available to a USER, and makes no admin request', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp(`/admin/listings/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
    expect(adminUrls(fetchMock)).toEqual([]);
  });
});

describe('admin users tab (FR-56, FR-57)', () => {
  const person = (overrides = {}) => ({
    id: 'u2',
    name: 'Sam Student',
    email: 'sam@example.edu',
    role: 'USER',
    status: 'ACTIVE',
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  });
  const posts = (fetchMock) => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

  it('is reached from the tab, shows status badges, and offers no action on admins', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/users': () =>
        jsonResponse(
          200,
          listingPage([
            person(),
            person({ id: 'u3', name: 'Sue Spammer', status: 'SUSPENDED' }),
            person({ id: 'a1', name: 'Ada Admin', role: 'ADMIN' }),
          ]),
        ),
    });
    renderApp('/admin');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Users' }));

    const rows = await screen.findAllByRole('listitem');
    expect(within(rows[0]).getByText('Active')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
    expect(within(rows[1]).getByText('Suspended')).toBeInTheDocument();
    expect(within(rows[1]).getByRole('button', { name: 'Reinstate' })).toBeInTheDocument();
    expect(within(rows[2]).queryByRole('button')).not.toBeInTheDocument();
  });

  it('requires a reason, suspends in one request, and reloads the list', async () => {
    let suspended = false;
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/users': () =>
        jsonResponse(200, listingPage([person(suspended ? { status: 'SUSPENDED' } : {})])),
      'POST /api/admin/users/u2/suspend': () => {
        suspended = true;
        return jsonResponse(200, { data: { user: person({ status: 'SUSPENDED' }) } });
      },
    });
    renderApp('/admin/users');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Suspend' }));
    expect(screen.getByRole('heading', { name: 'Suspend Sam Student?' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Suspend account' }));
    expect(
      await screen.findByText('Give a reason for suspending this account'),
    ).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);

    await user.type(screen.getByLabelText(/Reason/), ' Posting adverts ');
    await user.dblClick(screen.getByRole('button', { name: 'Suspend account' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Sam Student is suspended');
    expect(posts(fetchMock)).toHaveLength(1);
    expect(JSON.parse(posts(fetchMock)[0][1].body)).toEqual({ reason: 'Posting adverts' });
    expect(await screen.findByRole('button', { name: 'Reinstate' })).toBeInTheDocument();
  });

  it('reinstates after confirming, and shows a server error in place', async () => {
    let calls = 0;
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/users': () =>
        jsonResponse(200, listingPage([person({ status: 'SUSPENDED' })])),
      'POST /api/admin/users/u2/reinstate': () => {
        calls += 1;
        return calls === 1
          ? jsonResponse(409, {
              error: { code: 'CONFLICT', message: 'This account is not suspended' },
            })
          : jsonResponse(200, { data: { user: person() } });
      },
    });
    renderApp('/admin/users');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Reinstate' }));
    await user.click(screen.getByRole('button', { name: 'Reinstate' }));
    expect(await screen.findByText('This account is not suspended')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reinstate' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Sam Student is reinstated');
  });

  it('debounces the search and shows an empty state', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/users': () => jsonResponse(200, listingPage()),
    });
    renderApp('/admin/users');
    const user = userEvent.setup();
    await screen.findByText('No users match.');

    await user.type(screen.getByLabelText('Name or email'), 'sam');
    await waitFor(() => expect(adminUrls(fetchMock)).toContain('/api/admin/users?q=sam'));
    expect(adminUrls(fetchMock).filter((url) => url.includes('q='))).toEqual([
      '/api/admin/users?q=sam',
    ]);
  });

  it('keeps the current results in place while a new search loads, instead of a spinner', async () => {
    let answerSearch;
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/users': (_body, url) =>
        url.includes('q=')
          ? new Promise((resolve) => {
              answerSearch = () =>
                resolve(jsonResponse(200, listingPage([person({ id: 'u5', name: 'Bob B' })])));
            })
          : jsonResponse(200, listingPage([person()])),
    });
    renderApp('/admin/users');
    const user = userEvent.setup();
    await screen.findByText('Sam Student');
    const results = screen.getByText('Sam Student').closest('[aria-live]');

    await user.type(screen.getByLabelText('Name or email'), 'bob{Enter}');
    await waitFor(() => expect(results).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByText('Sam Student')).toBeInTheDocument();
    expect(results).toHaveClass('opacity-60');
    expect(screen.queryByText('Loading users…')).not.toBeInTheDocument();

    answerSearch();
    expect(await screen.findByText('Bob B')).toBeInTheDocument();
    expect(screen.queryByText('Sam Student')).not.toBeInTheDocument();
    expect(results).toHaveAttribute('aria-busy', 'false');
    expect(results).not.toHaveClass('opacity-60');
  });
});

describe('admin overview (FR-54)', () => {
  it('shows listing and claim counts by status above the tabs', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.admin),
      'GET /api/admin/overview': () =>
        jsonResponse(200, {
          data: {
            listings: { OPEN: 4, CLAIMED: 1, RECOVERED: 0, CLOSED: 0, REMOVED: 2 },
            claims: { PENDING: 3, APPROVED: 1, REJECTED: 0, WITHDRAWN: 0, CANCELLED: 5 },
          },
        }),
    });
    renderApp('/admin');

    const listings = (await screen.findByRole('heading', { name: 'Listings' })).parentElement;
    expect(within(listings).getByText('Open').nextSibling).toHaveTextContent('4');
    expect(within(listings).getByText('Removed by moderator').nextSibling).toHaveTextContent('2');
    const claims = screen.getByRole('heading', { name: 'Claims' }).parentElement;
    expect(within(claims).getByText('Pending').nextSibling).toHaveTextContent('3');
    expect(within(claims).getByText('Cancelled').nextSibling).toHaveTextContent('5');
  });
});
