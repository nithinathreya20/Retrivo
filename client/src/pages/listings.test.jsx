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
import { localDateString, parsePage } from '../lib/listings.js';

const SECRET = 'Cat sticker on the back';

const found = {
  id: '65a000000000000000000001',
  type: 'FOUND',
  title: 'Black backpack',
  description: 'Black backpack with a laptop sleeve',
  category: 'Bags',
  location: 'Main library',
  eventDate: '2026-12-14',
  status: 'OPEN',
  createdAt: '2026-12-14T10:00:00.000Z',
};

const lost = {
  ...found,
  id: '65a000000000000000000002',
  type: 'LOST',
  title: 'Blue bottle',
  description: 'Steel bottle with a dent',
};

const detail = (listing, isOwner) => () =>
  jsonResponse(200, { data: { listing, viewer: { isOwner } } });

function requestedUrls(fetchMock) {
  return fetchMock.mock.calls.map(([url]) => url);
}

describe('Browse (FR-20 to FR-25)', () => {
  it('shows listing cards from the server', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () => jsonResponse(200, listingPage([found, lost])),
    });
    renderApp('/browse');

    expect(await screen.findByRole('link', { name: /Black backpack/ })).toHaveAttribute(
      'href',
      `/listings/${found.id}`,
    );
    expect(screen.getByText('2 listings')).toBeInTheDocument();
  });

  it('sends filters to the server and keeps them in the URL', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await screen.findByText('Nothing matches.');
    await user.selectOptions(screen.getByLabelText('Type'), 'FOUND');
    await waitFor(() => expect(router.state.location.search).toBe('?type=FOUND'));

    await user.type(screen.getByLabelText('Keyword'), 'bott');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(requestedUrls(fetchMock)).toContain('/api/listings?q=bott&type=FOUND'),
    );
    expect(router.state.location.search).toBe('?type=FOUND&q=bott');
  });

  it('reads filters from the URL on load', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse?category=Keys&page=2');
    await screen.findByText('Nothing matches.');
    expect(requestedUrls(fetchMock)).toContain('/api/listings?category=Keys&page=2');
    expect(screen.getByLabelText('Category')).toHaveValue('Keys');
  });

  it('pages through results', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () => jsonResponse(200, listingPage([found], { total: 13 })),
    });
    const user = userEvent.setup();
    renderApp('/browse');

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(requestedUrls(fetchMock)).toContain('/api/listings?page=2'));
  });

  it('shows an error state with a retry', async () => {
    let calls = 0;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () => {
        calls += 1;
        return calls === 1
          ? jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: 'Server exploded' } })
          : jsonResponse(200, listingPage([found]));
      },
    });
    const user = userEvent.setup();
    renderApp('/browse');

    expect(await screen.findByText('Server exploded')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /Black backpack/ })).toBeInTheDocument();
  });

  it('moves a bookmarked page past the end to the last page (IM-3)', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': (body, url) =>
        jsonResponse(
          200,
          url.includes('page=5')
            ? listingPage([], { page: 5, total: 13 })
            : listingPage([found], { page: 2, total: 13 }),
        ),
    });
    const { router } = renderApp('/browse?category=Keys&page=5');

    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=Keys&page=2');
    expect(requestedUrls(fetchMock)).toContain('/api/listings?category=Keys&page=2');
  });

  it('ignores an invalid page instead of showing a field error (IM-4)', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse?page=abc&type=LOST');

    await screen.findByText('Nothing matches.');
    expect(requestedUrls(fetchMock)).toContain('/api/listings?type=LOST');
    expect(screen.queryByText(/correct the highlighted fields/i)).not.toBeInTheDocument();
  });
});

describe('Report form (US-04, US-05)', () => {
  it('validates on the client and does not submit an invalid FOUND report', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const user = userEvent.setup();
    renderApp('/listings/new?type=FOUND');

    await user.click(await screen.findByRole('button', { name: 'Report found item' }));

    expect(screen.getByLabelText('Title')).toHaveAccessibleDescription('Title is required');
    expect(screen.getByLabelText('Private details')).toHaveAccessibleDescription(
      'Private details are required for found items',
    );
    expect(screen.getByLabelText('Category')).toHaveAccessibleDescription('Choose a category');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('has no private section for LOST, and posts without private details', async () => {
    let posted;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/listings': (body) => {
        posted = body;
        return jsonResponse(201, { data: { listing: { ...lost, id: 'new-id' } } });
      },
      'GET /api/listings/new-id': detail({ ...lost, id: 'new-id' }, true),
    });
    const user = userEvent.setup();
    const { router } = renderApp('/listings/new?type=FOUND');

    await screen.findByLabelText('Private details');
    await user.click(screen.getByRole('radio', { name: 'I lost something' }));
    expect(screen.queryByLabelText('Private details')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Blue bottle');
    await user.selectOptions(screen.getByLabelText('Category'), 'Water Bottles');
    await user.type(screen.getByLabelText('Description'), 'Steel bottle with a dent');
    await user.type(screen.getByLabelText('Location'), 'Sports complex');
    await user.type(screen.getByLabelText('Date lost'), localDateString());
    await user.click(screen.getByRole('button', { name: 'Report lost item' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/listings/new-id'));
    expect(posted).toEqual({
      type: 'LOST',
      title: 'Blue bottle',
      category: 'Water Bottles',
      description: 'Steel bottle with a dent',
      location: 'Sports complex',
      eventDate: localDateString(),
    });
  });

  it('shows server field errors next to the fields', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'POST /api/listings': () =>
        jsonResponse(400, {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Please correct the highlighted fields',
            details: { fields: { location: 'Location is too vague' } },
          },
        }),
    });
    const user = userEvent.setup();
    renderApp('/listings/new?type=LOST');

    await user.type(await screen.findByLabelText('Title'), 'Blue bottle');
    await user.selectOptions(screen.getByLabelText('Category'), 'Other');
    await user.type(screen.getByLabelText('Description'), 'Steel bottle with a dent');
    await user.type(screen.getByLabelText('Location'), 'Here');
    await user.type(screen.getByLabelText('Date lost'), localDateString());
    await user.click(screen.getByRole('button', { name: 'Report lost item' }));

    expect(await screen.findByText('Location is too vague')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Please correct the highlighted fields');
  });

  it('is not available to admins (R-2)', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/listings/new');
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
  });
});

describe('Listing detail and private details (FR-12, FR-26, FR-27)', () => {
  it('never requests or shows private details for a non-owner', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(found, false),
    });
    renderApp(`/listings/${found.id}`);

    expect(await screen.findByRole('heading', { name: 'Black backpack' })).toBeInTheDocument();
    expect(screen.getByText(/by a Retrivo user/)).toBeInTheDocument();
    expect(screen.queryByText(/Private details/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit listing' })).not.toBeInTheDocument();
    expect(requestedUrls(fetchMock).some((url) => url.endsWith('/private'))).toBe(false);
  });

  it('shows the creator their private details and owner actions', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(found, true),
      [`GET /api/listings/${found.id}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: SECRET } }),
    });
    renderApp(`/listings/${found.id}`);

    expect(await screen.findByTestId('private-details')).toHaveTextContent(SECRET);
    expect(screen.getByRole('link', { name: 'Edit listing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close listing' })).toBeInTheDocument();
    // An open FOUND listing becomes recoverable only after a claim is approved.
    expect(screen.queryByRole('button', { name: 'Mark as recovered' })).not.toBeInTheDocument();
  });

  it('shows the 404 page for an unknown or hidden listing', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings/nope': () =>
        jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Listing not found' } }),
    });
    renderApp('/listings/nope');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('lets the creator close a listing with a reason', async () => {
    let closed = false;
    let sentBody;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${lost.id}`]: () =>
        detail(
          closed ? { ...lost, status: 'CLOSED', closedReason: 'Found it myself' } : lost,
          true,
        )(),
      [`POST /api/listings/${lost.id}/close`]: (body) => {
        sentBody = body;
        closed = true;
        return jsonResponse(200, { data: { listing: { ...lost, status: 'CLOSED' } } });
      },
    });
    const user = userEvent.setup();
    renderApp(`/listings/${lost.id}`);

    await user.click(await screen.findByRole('button', { name: 'Close listing' }));
    const form = screen.getByRole('heading', { name: 'Close this listing?' }).closest('form');
    await user.type(within(form).getByLabelText('Reason (optional)'), 'Found it myself');
    await user.click(within(form).getByRole('button', { name: 'Close listing' }));

    expect(await screen.findByText('You closed this listing: Found it myself')).toBeInTheDocument();
    expect(sentBody).toEqual({ reason: 'Found it myself' });
    expect(screen.getAllByText('Closed').length).toBeGreaterThan(0);
  });
});

describe('Edit (FR-13)', () => {
  it('sends only the changed fields', async () => {
    let patched;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(found, true),
      [`GET /api/listings/${found.id}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: SECRET } }),
      [`PATCH /api/listings/${found.id}`]: (body) => {
        patched = body;
        return jsonResponse(200, { data: { listing: found } });
      },
    });
    const user = userEvent.setup();
    const { router } = renderApp(`/listings/${found.id}/edit`);

    const title = await screen.findByLabelText('Title');
    expect(screen.getByLabelText('Private details')).toHaveValue(SECRET);
    await user.clear(title);
    await user.type(title, 'Black Jansport backpack');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/listings/${found.id}`));
    expect(patched).toEqual({ title: 'Black Jansport backpack' });
  });

  it("shows 404 when the user isn't the creator", async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(found, false),
    });
    renderApp(`/listings/${found.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('saves a title fix on a listing whose date is now over 365 days old (IM-2)', async () => {
    const old = { ...found, eventDate: '2020-01-15' };
    let patched;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(old, true),
      [`GET /api/listings/${found.id}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: SECRET } }),
      [`PATCH /api/listings/${found.id}`]: (body) => {
        patched = body;
        return jsonResponse(200, { data: { listing: old } });
      },
    });
    const user = userEvent.setup();
    const { router } = renderApp(`/listings/${found.id}/edit`);

    const title = await screen.findByLabelText('Title');
    await user.type(title, ' (Jansport)');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/listings/${found.id}`));
    expect(patched).toEqual({ title: 'Black backpack (Jansport)' });
  });

  it('still rejects changing the date to one outside the window', async () => {
    const old = { ...found, eventDate: '2020-01-15' };
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(old, true),
      [`GET /api/listings/${found.id}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: SECRET } }),
    });
    const user = userEvent.setup();
    renderApp(`/listings/${found.id}/edit`);

    const date = await screen.findByLabelText('Date found');
    await user.clear(date);
    await user.type(date, '2020-01-10');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/within the last 365 days/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('says a claimed listing is locked instead of showing the form (R-4, Code0 CL-2)', async () => {
    const claimed = { ...found, claimCount: 1 };
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      [`GET /api/listings/${found.id}`]: detail(claimed, true),
      [`GET /api/listings/${found.id}/private`]: () =>
        jsonResponse(200, { data: { privateDetails: SECRET } }),
    });
    renderApp(`/listings/${found.id}/edit`);

    expect(
      await screen.findByRole('heading', { name: "This listing can't be edited" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/already claimed this item/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });
});

describe('My listings (FR-17)', () => {
  it('shows an empty state with links to report', async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings/mine': () => jsonResponse(200, listingPage([])),
    });
    renderApp('/me/listings');
    expect(await screen.findByText("You haven't reported anything yet.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report a lost item' })).toHaveAttribute(
      'href',
      '/listings/new?type=LOST',
    );
  });

  it("lists the user's listings with their status", async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings/mine': () =>
        jsonResponse(200, listingPage([{ ...lost, status: 'REMOVED' }, found])),
    });
    renderApp('/me/listings');
    expect(await screen.findByText('Removed by moderator')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Black backpack/ })).toBeInTheDocument();
  });

  it('moves a page past the end to the last page, and ignores an invalid one', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings/mine': (body, url) =>
        jsonResponse(
          200,
          url.includes('page=9')
            ? listingPage([], { page: 9, total: 3 })
            : listingPage([found], { total: 3 }),
        ),
    });
    const { router } = renderApp('/me/listings?page=9');

    expect(await screen.findByRole('link', { name: /Black backpack/ })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(requestedUrls(fetchMock).filter((u) => u.startsWith('/api/listings/mine'))).toEqual([
      '/api/listings/mine?page=9',
      '/api/listings/mine',
    ]);
  });
});

describe('navigation by role', () => {
  it('shows Report item and My listings to users only', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');
    expect(await screen.findByRole('link', { name: 'Report item' })).toBeInTheDocument();
    await openAccountMenu();
    expect(screen.getByRole('link', { name: 'My listings' })).toBeInTheDocument();
  });

  it('hides them from admins', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.admin) });
    renderApp('/browse');
    await screen.findByRole('link', { name: 'Admin' });
    await openAccountMenu();
    expect(screen.queryByRole('link', { name: 'Report item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My listings' })).not.toBeInTheDocument();
  });
});

describe('parsePage (IM-4)', () => {
  it('keeps valid pages and drops everything else', () => {
    expect(parsePage('3')).toBe('3');
    expect(parsePage('10000')).toBe('10000');
    for (const bad of [null, '', '1', '0', '-2', 'abc', '2.5', '1e3', '10001', ' 2']) {
      expect(parsePage(bad)).toBe('');
    }
  });
});

describe('Browse discovery (debounced search, dates, races)', () => {
  const browseUrls = (fetchMock) =>
    requestedUrls(fetchMock).filter((url) => url.startsWith('/api/listings'));

  it('debounces typing: one request for the whole word, page reset, URL updated', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse?type=LOST&page=2');
    const user = userEvent.setup();

    await screen.findByText('Nothing matches.');
    await user.type(screen.getByLabelText('Keyword'), 'bottle');

    await waitFor(() => expect(router.state.location.search).toBe('?type=LOST&q=bottle'));
    await waitFor(() =>
      expect(browseUrls(fetchMock)).toEqual([
        '/api/listings?type=LOST&page=2',
        '/api/listings?q=bottle&type=LOST',
      ]),
    );
  });

  it('Enter applies the keyword at once', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse');
    const user = userEvent.setup();

    await screen.findByText('Nothing matches.');
    await user.type(screen.getByLabelText('Location'), ' library {Enter}');
    expect(router.state.location.search).toBe('?location=library');
    await waitFor(() => expect(browseUrls(fetchMock)).toContain('/api/listings?location=library'));
  });

  it('keeps the inputs in step with the URL when filters are cleared', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse?q=bottle&location=gym&category=Keys');
    const user = userEvent.setup();

    expect(await screen.findByLabelText('Keyword')).toHaveValue('bottle');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(router.state.location.search).toBe('');
    expect(screen.getByLabelText('Keyword')).toHaveValue('');
    expect(screen.getByLabelText('Location')).toHaveValue('');
    expect(screen.getByLabelText('Category')).toHaveValue('');
  });

  it('drops a keyword still waiting for the debounce when Clear filters is clicked (SD-4)', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    const { router } = renderApp('/browse?category=Keys');
    const user = userEvent.setup();

    await screen.findByText('Nothing matches.');
    // Typed and cleared well inside the 400 ms debounce.
    await user.type(screen.getByLabelText('Keyword'), 'bottle');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByLabelText('Keyword')).toHaveValue('');

    // Wait past the debounce: the keyword must not come back.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(router.state.location.search).toBe('');
    expect(browseUrls(fetchMock).some((url) => url.includes('q=bottle'))).toBe(false);
  });

  it('offers Clear filters as soon as a keyword is typed', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');
    const user = userEvent.setup();

    await screen.findByText('Nothing matches.');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Keyword'), 'b');
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('sends a date range, and catches a reversed one without a request (FR-24)', async () => {
    const fetchMock = mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse?from=2026-11-01&to=2026-11-30');
    await screen.findByText('Nothing matches.');
    expect(browseUrls(fetchMock)).toEqual(['/api/listings?from=2026-11-01&to=2026-11-30']);

    fetchMock.mockClear();
    renderApp('/browse?from=2026-12-01&to=2026-11-01');
    expect(await screen.findByText(/must be on or after the "from" date/)).toBeInTheDocument();
    expect(browseUrls(fetchMock)).toEqual([]);
  });

  it('never lets an outdated response replace newer results', async () => {
    let releaseFirst;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': (body, url) =>
        url === '/api/listings'
          ? new Promise((resolve) => {
              releaseFirst = () => resolve(jsonResponse(200, listingPage([found])));
            })
          : jsonResponse(200, listingPage([lost])),
    });
    const user = userEvent.setup();
    renderApp('/browse');

    await waitFor(() => expect(releaseFirst).toBeTypeOf('function'));
    await user.selectOptions(screen.getByLabelText('Type'), 'LOST');
    expect(await screen.findByRole('link', { name: /Blue bottle/ })).toBeInTheDocument();

    releaseFirst(); // the slow, older answer arrives last
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole('link', { name: /Blue bottle/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Black backpack/ })).not.toBeInTheDocument();
  });

  it("shows the server's message for an invalid bookmarked filter", async () => {
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/listings': () =>
        jsonResponse(400, {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Please correct the highlighted fields',
            details: { fields: { type: 'type must be LOST or FOUND' } },
          },
        }),
    });
    renderApp('/browse?type=lost');
    expect(await screen.findByText('type must be LOST or FOUND')).toBeInTheDocument();
  });
});

describe('Browse filters on small screens', () => {
  it('folds the filters behind a button that counts the active ones', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse?type=LOST&category=Keys');
    const user = userEvent.setup();
    const toggle = await screen.findByRole('button', { name: 'Filters, 2 active' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // The panel is collapsed by CSS (hidden below lg, display: contents from lg).
    const panel = document.getElementById(toggle.getAttribute('aria-controls'));
    expect(panel).toHaveClass('hidden', 'lg:contents');
    expect(within(panel).getByLabelText('Type')).toHaveValue('LOST');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('contents');
    expect(panel).not.toHaveClass('hidden');
  });

  it('shows no count when only the keyword is used', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse?q=bottle');
    expect(await screen.findByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });
});
