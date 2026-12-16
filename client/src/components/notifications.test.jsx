import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsonResponse, listingPage, meAs, mockApi, renderApp, users } from '../test/utils.jsx';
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
  it('shows a red count only on sections with something new', async () => {
    const { handlers } = notificationsApi({ reviews: 3, claims: 0, activity: 250 });
    mockApi({ 'GET /api/auth/me': meAs(users.user), ...handlers });
    renderApp('/browse');

    const reviews = await nav().findByRole('link', { name: /Claims to review/ });
    await waitFor(() => expect(badgeOf(reviews)).toHaveTextContent('3'));
    expect(badgeOf(reviews)).toHaveClass('bg-red-600');
    expect(reviews).toHaveAccessibleName('Claims to review, 3 new');
    expect(badgeOf(nav().getByRole('link', { name: /My activity/ }))).toHaveTextContent('99+');
    expect(badgeOf(nav().getByRole('link', { name: /My claims/ }))).toBeNull();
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
    await nav().findByRole('link', { name: 'Claims to review' });
    await waitFor(() => expect(asked).toBeGreaterThan(0));
    expect(screen.queryByTestId('nav-badge')).toBeNull();
  });

  it('appears when something new arrives and clears when its page is opened', async () => {
    const { server, handlers } = notificationsApi({ reviews: 0, claims: 0, activity: 0 });
    mockApi({
      'GET /api/auth/me': meAs(users.user),
      'GET /api/claims/to-review': () => jsonResponse(200, listingPage()),
      ...handlers,
    });
    renderApp('/browse');
    const reviews = await nav().findByRole('link', { name: 'Claims to review' });

    // A claim arrives; the next refresh (here: the window regaining focus) shows it.
    server.counts.reviews = 1;
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(badgeOf(reviews)).toHaveTextContent('1'));

    await userEvent.click(reviews);
    await screen.findByRole('heading', { name: 'Claims to review' });
    expect(badgeOf(reviews)).toBeNull();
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
    await waitFor(() => expect(badgeOf(adminLink)).toHaveTextContent('4'));
    const tabs = within(screen.getByRole('navigation', { name: 'Admin sections' }));
    const activityTab = tabs.getByRole('link', { name: /Activity/ });
    expect(badgeOf(activityTab)).toHaveTextContent('4');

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
    const reviews = await nav().findByRole('link', { name: 'Claims to review' });
    await waitFor(() => expect(polls).toBe(1));

    expect(NOTIFICATION_POLL_MS).toBe(10_000);
    server.counts.reviews = 1;
    await act(() => vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_MS));
    await waitFor(() => expect(badgeOf(reviews)).toHaveTextContent('1'));
    expect(polls).toBe(2);

    // Hidden: no requests at all, however long it stays hidden.
    setHidden(true);
    server.counts.reviews = 2;
    await act(() => vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_MS * 5));
    expect(polls).toBe(2);
    expect(badgeOf(reviews)).toHaveTextContent('1');

    // Shown again: refreshed at once, without waiting for the next tick.
    setHidden(false);
    await waitFor(() => expect(badgeOf(reviews)).toHaveTextContent('2'));
    expect(polls).toBe(3);
  });
});
