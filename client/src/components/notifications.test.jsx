import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  jsonResponse,
  listingPage,
  meAs,
  mockApi,
  openAccountMenu,
  renderApp,
  users,
} from '../test/utils.jsx';
import { NOTIFICATION_POLL_MS } from '../lib/useNotifications.js';

/** A notifications endpoint whose counts the test can change, recording mark-seen calls. */
function notificationsApi(initial) {
  const server = { counts: { ...initial }, seen: [] };
  const handlers = {
    'GET /api/notifications': () => jsonResponse(200, { data: server.counts }),
  };
  for (const section of Object.keys(initial)) {
    handlers[`POST /api/notifications/${section}/seen`] = () => {
      server.seen.push(section);
      server.counts[section] = 0;
      return jsonResponse(204);
    };
  }
  return { server, handlers };
}

const nav = () => within(screen.getByRole('navigation', { name: 'Main' }));
const badgeOf = (link) => within(link).queryByTestId('nav-badge');
const accountBadge = () => screen.queryByTestId('account-badge');

let hidden = false;
Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
const setHidden = (value) => {
  hidden = value;
  act(() => document.dispatchEvent(new Event('visibilitychange')));
};

afterEach(() => {
  hidden = false;
  vi.useRealTimers();
});

describe('Header notification badges', () => {
  it('shows a red dot only on sections with something new', async () => {
    const { handlers } = notificationsApi({ reviews: 3, claims: 0, activity: 250 });
    mockApi({ 'GET /api/auth/me': meAs(users.user), ...handlers });
    renderApp('/browse');

    const menu = await openAccountMenu();
    const reviews = nav().getByRole('link', { name: /Claims to review/ });
    await waitFor(() => expect(badgeOf(reviews)).toBeInTheDocument());
    expect(badgeOf(reviews)).toHaveClass('bg-red-600');
    expect(reviews).toHaveAccessibleName('Claims to review, new');
    // A plain dot: no number, however many items are new.
    expect(badgeOf(reviews)).toBeEmptyDOMElement();
    expect(badgeOf(nav().getByRole('link', { name: /My activity/ }))).toBeInTheDocument();
    expect(badgeOf(nav().getByRole('link', { name: /My claims/ }))).toBeNull();
    // The closed menu's button shows one red dot, so new items are visible at a glance.
    expect(accountBadge()).toBeEmptyDOMElement();
    expect(accountBadge()).toHaveClass('bg-red-600');
    expect(menu).toHaveAccessibleName('Account menu for Alice Student, new');
  });

  it('shows no badges when nothing is new', async () => {
    const { server, handlers } = notificationsApi({ reviews: 0, claims: 0, activity: 0 });
    let asked = 0;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      ...handlers,
      'GET /api/notifications': () => {
        asked += 1;
        return jsonResponse(200, { data: server.counts });
      },
    });
    renderApp('/browse');
    const menu = await openAccountMenu();
    await waitFor(() => expect(asked).toBeGreaterThan(0));
    expect(screen.queryByTestId('nav-badge')).toBeNull();
    expect(accountBadge()).toBeNull();
    expect(menu).toHaveAccessibleName('Account menu for Alice Student');
  });

  it('appears when something new arrives and clears when its page is opened', async () => {
    const { server, handlers } = notificationsApi({ reviews: 0, claims: 0, activity: 0 });
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/claims/to-review': () => jsonResponse(200, listingPage()),
      ...handlers,
    });
    renderApp('/browse');
    await openAccountMenu();
    const reviews = nav().getByRole('link', { name: 'Claims to review' });

    // A claim arrives; the next refresh (here: the window regaining focus) shows it.
    server.counts.reviews = 1;
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(badgeOf(reviews)).toBeInTheDocument());
    expect(accountBadge()).toBeInTheDocument();

    await userEvent.click(reviews);
    await screen.findByRole('heading', { name: 'Claims to review' });
    expect(badgeOf(reviews)).toBeNull();
    expect(accountBadge()).toBeNull();
    await waitFor(() => expect(server.seen).toEqual(['reviews']));

    // Leaving the page doesn't bring the old count back.
    await userEvent.click(nav().getByRole('link', { name: 'Browse' }));
    act(() => window.dispatchEvent(new Event('focus')));
    await screen.findByRole('heading', { name: /browse/i });
    expect(badgeOf(reviews)).toBeNull();
  });

  it('shows admins new platform activity on the Admin link and the Activity tab', async () => {
    const { server, handlers } = notificationsApi({ admin: 4 });
    mockApi({ 'GET /api/auth/me': meAs(users.admin), ...handlers });
    renderApp('/admin');

    const adminLink = await nav().findByRole('link', { name: /^Admin/ });
    await waitFor(() => expect(badgeOf(adminLink)).toBeInTheDocument());
    const tabs = within(screen.getByRole('navigation', { name: 'Admin sections' }));
    const activityTab = tabs.getByRole('link', { name: /Activity/ });
    expect(badgeOf(activityTab)).toBeInTheDocument();

    await userEvent.click(activityTab);
    expect(badgeOf(activityTab)).toBeNull();
    expect(badgeOf(adminLink)).toBeNull();
    await waitFor(() => expect(server.seen).toEqual(['admin']));
  });

  it('polls every 10 s while visible, pauses while hidden, and refreshes when shown', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server, handlers } = notificationsApi({ reviews: 0, claims: 0, activity: 0 });
    let polls = 0;
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      ...handlers,
      'GET /api/notifications': () => {
        polls += 1;
        return jsonResponse(200, { data: server.counts });
      },
    });
    renderApp('/browse');
    await openAccountMenu();
    const reviews = nav().getByRole('link', { name: 'Claims to review' });
    await waitFor(() => expect(polls).toBe(1));

    expect(NOTIFICATION_POLL_MS).toBe(10_000);
    server.counts.reviews = 1;
    await act(() => vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_MS));
    await waitFor(() => expect(badgeOf(reviews)).toBeInTheDocument());
    expect(polls).toBe(2);

    // Hidden: no requests at all, however long it stays hidden.
    setHidden(true);
    server.counts.reviews = 2;
    await act(() => vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_MS * 5));
    expect(polls).toBe(2);
    expect(badgeOf(reviews)).toBeInTheDocument();

    // Shown again: refreshed at once, without waiting for the next tick.
    setHidden(false);
    await waitFor(() => expect(badgeOf(reviews)).toBeInTheDocument());
    expect(polls).toBe(3);
  });

  it('opens and closes the account menu with the mouse and the keyboard', async () => {
    mockApi({ 'GET /api/auth/me': meAs(users.user) });
    renderApp('/browse');
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: /^Account menu/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(nav().queryByRole('link', { name: 'My listings' })).toBeNull();

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(nav().getByText('alice@example.edu')).toBeVisible();

    // Escape closes it and puts focus back on the button.
    await user.tab();
    expect(nav().getByRole('link', { name: 'My listings' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();

    // A click outside closes it.
    await user.click(button);
    await user.click(screen.getByRole('heading', { name: 'Browse listings' }));
    expect(button).toHaveAttribute('aria-expanded', 'false');

    // Following a link closes it.
    await user.click(button);
    await user.click(nav().getByRole('link', { name: 'My listings' }));
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});
