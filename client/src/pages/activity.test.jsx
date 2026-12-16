import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  jsonResponse,
  listingPage,
  meAs,
  mockApi,
  renderApp,
  users,
  openAccountMenu,
} from '../test/utils.jsx';
import { describeActivity } from '../lib/activity.js';

const ID = '65a000000000000000000001';
const listing = { id: ID, title: 'Black backpack', type: 'FOUND' };
const entry = (action, overrides = {}) => ({
  id: `${action}-${overrides.isMine ? 'mine' : 'theirs'}`,
  action,
  createdAt: '2026-12-15T10:00:00.000Z',
  listing,
  cause: null,
  changedFields: null,
  isMine: false,
  ...overrides,
});

const activityUrls = (fetchMock) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes('activity'));

describe('describeActivity (US-14)', () => {
  it("speaks from the viewer's side and never names another person", () => {
    expect(describeActivity(entry('CLAIM_APPROVED'))).toBe(
      "Your claim on 'Black backpack' was approved",
    );
    expect(describeActivity(entry('CLAIM_APPROVED', { isMine: true }))).toBe(
      "You approved a claim on 'Black backpack'",
    );
    expect(describeActivity(entry('CLAIM_SUBMITTED'))).toBe(
      "A claim was submitted on your listing 'Black backpack'",
    );
    expect(describeActivity(entry('CLAIM_REJECTED', { cause: 'ANOTHER_CLAIM_APPROVED' }))).toBe(
      "Your claim on 'Black backpack' was rejected because another claim was approved",
    );
    expect(describeActivity(entry('CLAIM_CANCELLED', { cause: 'LISTING_REMOVED' }))).toBe(
      "A claim on 'Black backpack' was cancelled because the listing was removed by a moderator",
    );
    expect(
      describeActivity(
        entry('LISTING_UPDATED', { isMine: true, changedFields: ['private details'] }),
      ),
    ).toBe("You edited 'Black backpack' (private details)");
    expect(describeActivity(entry('LISTING_REMOVED'))).toBe(
      "Your listing 'Black backpack' was removed by a moderator",
    );
  });
});

describe('My activity page (FR-41)', () => {
  it('is linked in the nav for USERs and lists entries that link to their listing', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/activity/mine': () =>
        jsonResponse(
          200,
          listingPage([entry('CLAIM_APPROVED'), entry('CLAIM_SUBMITTED', { isMine: true })]),
        ),
    });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await openAccountMenu();
    await user.click(screen.getByRole('link', { name: 'My activity' }));
    expect(router.state.location.pathname).toBe('/me/activity');
    const items = await screen.findAllByRole('listitem');
    expect(items[0]).toHaveTextContent("Your claim on 'Black backpack' was approved");
    expect(within(items[1]).getByRole('link')).toHaveAttribute('href', `/listings/${ID}`);
  });

  it('is not offered to admins', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/me/activity');
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My activity' })).not.toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/me/activity');
    expect(await screen.findByText('Nothing has happened yet.')).toBeInTheDocument();
  });

  it('shows an error with a retry', async () => {
    let fail = true;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/activity/mine': () =>
        fail
          ? jsonResponse(500, {
              error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
            })
          : jsonResponse(200, listingPage([entry('CLAIM_APPROVED')])),
    });
    renderApp('/me/activity');
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    fail = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/was approved/)).toBeInTheDocument();
  });

  it('pages through entries', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/activity/mine': () =>
        jsonResponse(200, listingPage([entry('CLAIM_APPROVED')], { total: 30 })),
    });
    renderApp('/me/activity');
    await screen.findByText('Page 1 of 3');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(activityUrls(fetchMock)).toEqual([
        '/api/activity/mine?page=1',
        '/api/activity/mine?page=2',
      ]),
    );
  });
});

describe('listing timeline (FR-43)', () => {
  const detailListing = {
    ...listing,
    description: 'Black backpack with a laptop sleeve',
    category: 'Bags',
    location: 'Main library',
    eventDate: '2026-12-14',
    status: 'OPEN',
    createdAt: '2026-12-14T10:00:00.000Z',
    claimCount: 1,
    pendingClaimCount: 1,
  };
  const detail = (isOwner) => () =>
    jsonResponse(200, { data: { listing: detailListing, viewer: { isOwner, myClaim: null } } });

  it('shows the timeline on the owner panel, without links back to the same listing', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${ID}`]: detail(true),
      [`GET /api/listings/${ID}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: 'secret' } }),
      [`GET /api/listings/${ID}/claims`]: () =>
        jsonResponse(200, { data: { listing: detailListing, claims: [] } }),
      [`GET /api/listings/${ID}/activity`]: () =>
        jsonResponse(
          200,
          listingPage([entry('CLAIM_SUBMITTED'), entry('LISTING_CREATED', { isMine: true })]),
        ),
    });
    renderApp(`/listings/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
    expect(
      await screen.findByText("A claim was submitted on your listing 'Black backpack'"),
    ).toBeInTheDocument();
    expect(screen.getByText("You reported 'Black backpack'").closest('a')).toBeNull();
  });

  it("isn't requested or shown for someone else's listing", async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${ID}`]: detail(false),
    });
    renderApp(`/listings/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Black backpack' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Timeline' })).not.toBeInTheDocument();
    expect(activityUrls(fetchMock)).toEqual([]);
  });
});
