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

const SECRET = 'Cat sticker on the back';
const CLAIM_TEXT = 'Blue case with a crack in the top-left corner';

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
const ownerListing = { ...listing, claimCount: 0, pendingClaimCount: 0 };
const URL = `/api/listings/${listing.id}`;

const detail = (data, viewer) => () =>
  jsonResponse(200, {
    data: { listing: data, viewer: { isOwner: false, myClaim: null, ...viewer } },
  });

const claim = (overrides = {}) => ({
  id: 'c1',
  status: 'PENDING',
  identifyingDetails: CLAIM_TEXT,
  additionalInfo: null,
  rejectionNote: null,
  createdAt: '2026-12-15T09:00:00.000Z',
  decidedAt: null,
  ...overrides,
});

function calls(fetchMock) {
  return fetchMock.mock.calls.map(([url, init = {}]) => ({
    key: `${init.method ?? 'GET'} ${url}`,
    body: init.body ? JSON.parse(init.body) : undefined,
  }));
}

describe('claiming a found item (FR-27, FR-30, US-09)', () => {
  it('validates on the client, then posts the claim in the body and shows the pending claim', async () => {
    let submitted = false;
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: () =>
        detail(listing, { myClaim: submitted ? { id: 'c1', status: 'PENDING' } : null })(),
      [`POST ${URL}/claims`]: () => {
        submitted = true;
        return jsonResponse(201, { data: { claim: claim() } });
      },
      'GET /api/claims/c1': () =>
        jsonResponse(200, {
          data: {
            claim: { ...claim(), listing: { ...listing, viewable: true }, handover: null },
            viewer: { role: 'claimant' },
          },
        }),
    });
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'This is mine. Claim it' }));
    await user.type(screen.getByLabelText('Identifying details'), 'black phone');
    await user.click(screen.getByRole('button', { name: 'Submit claim' }));
    expect(
      screen.getByText('Identifying details must be at least 20 characters'),
    ).toBeInTheDocument();
    expect(calls(fetchMock).some((c) => c.key.startsWith('POST'))).toBe(false);

    await user.clear(screen.getByLabelText('Identifying details'));
    await user.type(screen.getByLabelText('Identifying details'), CLAIM_TEXT);
    await user.click(screen.getByRole('button', { name: 'Submit claim' }));

    expect(await screen.findByText('Claim pending')).toBeInTheDocument();
    const post = calls(fetchMock).find((c) => c.key === `POST ${URL}/claims`);
    expect(post.body).toEqual({ identifyingDetails: CLAIM_TEXT });
    // The claim text never goes into a URL, and the private details are never requested.
    for (const { key } of calls(fetchMock)) {
      expect(key).not.toContain('crack');
      expect(key).not.toContain('/private');
      expect(key).not.toBe(`GET ${URL}/claims`);
    }
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it('sends one request when the submit button is clicked twice', async () => {
    let posts = 0;
    let release;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: detail(listing),
      [`POST ${URL}/claims`]: () => {
        posts += 1;
        return new Promise((resolve) => {
          release = () =>
            resolve(jsonResponse(409, { error: { code: 'CONFLICT', message: 'Already claimed' } }));
        });
      },
    });
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'This is mine. Claim it' }));
    await user.type(screen.getByLabelText('Identifying details'), CLAIM_TEXT);
    const submit = screen.getByRole('button', { name: 'Submit claim' });
    await user.click(submit);
    await user.dblClick(screen.getByRole('button', { name: 'Submitting…' }));
    expect(posts).toBe(1);

    release();
    expect(await screen.findByText('Already claimed')).toBeInTheDocument();
  });

  it('says a claimed item no longer accepts claims', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: detail({ ...listing, status: 'CLAIMED' }),
    });
    renderApp(`/listings/${listing.id}`);
    expect(await screen.findByText('This item is no longer accepting claims.')).toBeInTheDocument();
  });

  it('shows admins no claim button (R-2)', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin), [`GET ${URL}`]: detail(listing) });
    renderApp(`/listings/${listing.id}`);
    expect(await screen.findByRole('heading', { name: 'Black phone' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Claim it/ })).not.toBeInTheDocument();
  });
});

describe("the claimant's own claim (FR-32, FR-33, FR-37)", () => {
  it('shows the handover instructions and the finder contact once approved', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: detail(
        { ...listing, status: 'CLAIMED' },
        { myClaim: { id: 'c1', status: 'APPROVED' } },
      ),
      'GET /api/claims/c1': () =>
        jsonResponse(200, {
          data: {
            claim: {
              ...claim({ status: 'APPROVED' }),
              listing: { ...listing, status: 'CLAIMED', viewable: true },
              handover: {
                instructions: 'Library front desk, Mon-Fri 10-5',
                finder: { name: 'Fran Finder', email: 'fran@example.edu' },
              },
            },
            viewer: { role: 'claimant' },
          },
        }),
    });
    renderApp(`/listings/${listing.id}`);

    expect(await screen.findByText('Library front desk, Mon-Fri 10-5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'fran@example.edu' })).toHaveAttribute(
      'href',
      'mailto:fran@example.edu',
    );
    expect(screen.getByText('Claim approved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw claim' })).not.toBeInTheDocument();
  });

  it('withdraws a pending claim only after confirmation', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET ${URL}`]: detail(listing, { myClaim: { id: 'c1', status: 'PENDING' } }),
      'GET /api/claims/c1': () =>
        jsonResponse(200, {
          data: {
            claim: { ...claim(), listing: { ...listing, viewable: true }, handover: null },
            viewer: { role: 'claimant' },
          },
        }),
      'POST /api/claims/c1/withdraw': () =>
        jsonResponse(200, { data: { claim: claim({ status: 'WITHDRAWN' }) } }),
    });
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'Withdraw claim' }));
    expect(screen.getByText("You won't be able to claim this item again.")).toBeInTheDocument();
    expect(calls(fetchMock).some((c) => c.key.includes('withdraw'))).toBe(false);

    const panel = screen.getByRole('heading', { name: 'Withdraw this claim?' }).closest('form');
    await user.click(within(panel).getByRole('button', { name: 'Withdraw claim' }));
    await waitFor(() =>
      expect(calls(fetchMock).map((c) => c.key)).toContain('POST /api/claims/c1/withdraw'),
    );
  });
});

describe("the finder's review (FR-34 to FR-36, US-10)", () => {
  const review = (claims) => () =>
    jsonResponse(200, {
      data: {
        listing: { id: listing.id, status: 'OPEN', type: 'FOUND' },
        privateDetails: SECRET,
        claims,
      },
    });
  const ownerHandlers = (claims, extra = {}) => ({
    'GET /api/auth/me': meAs(users.user),
    [`GET ${URL}`]: () =>
      jsonResponse(200, {
        data: {
          listing: { ...ownerListing, claimCount: claims.length, pendingClaimCount: claims.length },
          viewer: { isOwner: true, myClaim: null },
        },
      }),
    [`GET ${URL}/private`]: () => jsonResponse(200, { data: { privateDetails: SECRET } }),
    [`GET ${URL}/claims`]: review(claims),
    ...extra,
  });

  it('shows each claim next to the private details and locks editing', async () => {
    mockApi(
      ownerHandlers([claim(), claim({ id: 'c2', identifyingDetails: 'Red phone, no case' })]),
    );
    renderApp(`/listings/${listing.id}`);

    const cards = await screen.findAllByTestId('claim-card');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText(SECRET)).toBeInTheDocument();
    expect(within(cards[0]).getByText(CLAIM_TEXT)).toBeInTheDocument();
    expect(within(cards[1]).getByText('Red phone, no case')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit listing' })).not.toBeInTheDocument();
    expect(screen.getByText(/Editing is locked/)).toBeInTheDocument();
  });

  it('requires handover instructions, warns about the other claims, and sends one approval', async () => {
    let approvals = 0;
    let release;
    const fetchMock = mockApi(
      ownerHandlers([claim(), claim({ id: 'c2' })], {
        'POST /api/claims/c1/approve': () => {
          approvals += 1;
          return new Promise((resolve) => {
            release = () =>
              resolve(
                jsonResponse(409, {
                  error: {
                    code: 'CONFLICT',
                    message: 'This listing is no longer open. Reload to see what changed.',
                  },
                }),
              );
          });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'Approve claim 1' }));
    expect(screen.getByText('This will reject the other 1 pending claim.')).toBeInTheDocument();

    const confirm = screen.getByRole('button', { name: 'Approve and share contact details' });
    await user.click(confirm);
    expect(screen.getByText('Handover instructions is required')).toBeInTheDocument();
    expect(approvals).toBe(0);

    await user.type(screen.getByLabelText('Handover instructions'), 'Library front desk, 10-5');
    await user.click(confirm);
    const busy = screen.getByRole('button', { name: 'Approving…' });
    expect(busy).toBeDisabled();
    await user.dblClick(busy);
    expect(approvals).toBe(1);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    release();
    expect(
      await screen.findByText('This listing is no longer open. Reload to see what changed.'),
    ).toBeInTheDocument();
    const body = calls(fetchMock).find((c) => c.key === 'POST /api/claims/c1/approve').body;
    expect(body).toEqual({ handoverInstructions: 'Library front desk, 10-5' });
  });

  it('rejects with an optional note after confirmation, then reloads', async () => {
    let rejected = false;
    const fetchMock = mockApi(
      ownerHandlers([claim()], {
        [`GET ${URL}/claims`]: () =>
          review([
            rejected ? claim({ status: 'REJECTED', rejectionNote: 'Wrong colour' }) : claim(),
          ])(),
        'POST /api/claims/c1/reject': () => {
          rejected = true;
          return jsonResponse(200, { data: { claim: claim({ status: 'REJECTED' }) } });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/listings/${listing.id}`);

    await user.click(await screen.findByRole('button', { name: 'Reject claim 1' }));
    await user.type(screen.getByLabelText('Note to the claimant (optional)'), 'Wrong colour');
    await user.click(screen.getByRole('button', { name: 'Reject claim' }));

    expect(await screen.findByText('Note: Wrong colour')).toBeInTheDocument();
    expect(screen.getByText('Claim rejected')).toBeInTheDocument();
    const body = calls(fetchMock).find((c) => c.key === 'POST /api/claims/c1/reject').body;
    expect(body).toEqual({ note: 'Wrong colour' });
  });

  it("shows the approved claimant's contact and no decision buttons", async () => {
    mockApi(
      ownerHandlers([], {
        [`GET ${URL}`]: () =>
          jsonResponse(200, {
            data: {
              listing: { ...ownerListing, status: 'CLAIMED', claimCount: 1 },
              viewer: { isOwner: true, myClaim: null },
            },
          }),
        [`GET ${URL}/claims`]: review([
          claim({
            status: 'APPROVED',
            handoverInstructions: 'Library front desk',
            claimant: { name: 'Cleo Claimant', email: 'cleo@example.edu' },
          }),
        ]),
      }),
    );
    renderApp(`/listings/${listing.id}`);

    expect(await screen.findByRole('link', { name: 'cleo@example.edu' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve claim/ })).not.toBeInTheDocument();
  });
});

describe('My claims and Claims to review pages (FR-32, FR-38)', () => {
  it('lists claims with their decision, handover details and removed listings', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/claims/mine': () =>
        jsonResponse(
          200,
          listingPage([
            {
              ...claim({ id: 'c1', status: 'APPROVED' }),
              listing: { ...listing, status: 'CLAIMED', viewable: true },
              handover: {
                instructions: 'Library front desk',
                finder: { name: 'Fran Finder', email: 'fran@example.edu' },
              },
            },
            {
              ...claim({ id: 'c2', status: 'REJECTED', rejectionNote: 'Wrong colour' }),
              listing: {
                ...listing,
                id: 'l2',
                title: 'Grey wallet',
                status: 'REMOVED',
                viewable: false,
              },
              handover: null,
            },
          ]),
        ),
    });
    renderApp('/me/claims');

    expect(await screen.findByRole('link', { name: 'Black phone' })).toHaveAttribute(
      'href',
      `/listings/${listing.id}`,
    );
    expect(screen.getByText('Library front desk')).toBeInTheDocument();
    expect(screen.getByText('Rejected: “Wrong colour”')).toBeInTheDocument();
    // Removed listing: title shown, no link (R-7).
    expect(screen.getByText('Grey wallet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Grey wallet' })).not.toBeInTheDocument();
  });

  it('shows an empty state for My claims', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/claims/mine': () => jsonResponse(200, listingPage([])),
    });
    renderApp('/me/claims');
    expect(await screen.findByText("You haven't claimed anything yet.")).toBeInTheDocument();
  });

  it('links each claim to review to its listing', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/claims/to-review': () =>
        jsonResponse(
          200,
          listingPage([
            {
              id: 'c1',
              status: 'PENDING',
              createdAt: '2026-12-15T09:00:00.000Z',
              listing: { ...listing, viewable: true },
            },
          ]),
        ),
    });
    renderApp('/me/reviews');
    expect(await screen.findByRole('link', { name: /Review/ })).toHaveAttribute(
      'href',
      `/listings/${listing.id}#claims`,
    );
  });

  it('shows pending-claim counts on My listings (FR-17)', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings/mine': () =>
        jsonResponse(200, listingPage([{ ...ownerListing, pendingClaimCount: 2, claimCount: 3 }])),
    });
    renderApp('/me/listings');
    expect(await screen.findByText('2 pending claims')).toBeInTheDocument();
  });

  it('shows claim links in the navigation to users only', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');
    await openAccountMenu();
    expect(screen.getByRole('link', { name: 'My claims' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Claims to review' })).toBeInTheDocument();
  });

  it('hides claim links from admins and keeps them off the claim pages', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/me/claims');
    expect(await screen.findByText('Not available')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My claims' })).not.toBeInTheDocument();
  });
});
