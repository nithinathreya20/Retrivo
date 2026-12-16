import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { api } from './api.js';

/** Opening one of these pages marks its section as seen. */
export const SECTION_BY_PATH = {
  '/me/reviews': 'reviews',
  '/me/claims': 'claims',
  '/me/activity': 'activity',
  '/admin/activity': 'admin',
};

export const NOTIFICATION_POLL_MS = 10_000;

/**
 * Header badge counts for the signed-in user (pass their id, or null when
 * signed out). Refreshed on every navigation, every 10 s while the tab is
 * visible, and as soon as the tab is shown again or regains focus. Hidden tabs
 * don't poll. The section of the page being viewed always reads 0.
 */
export function useNotifications(userId) {
  const { pathname } = useLocation();
  const [state, setState] = useState({ userId: null, counts: {} });
  const viewing = SECTION_BY_PATH[pathname];

  useEffect(() => {
    if (!userId) return undefined;
    let current = true;
    const refresh = () =>
      api.get('/notifications').then(
        (counts) => {
          if (current) setState({ userId, counts });
        },
        () => {}, // Badges are a hint: on error keep the last counts.
      );
    // Mark first, so the refreshed counts already exclude this section.
    (viewing ? api.post(`/notifications/${viewing}/seen`).catch(() => {}) : Promise.resolve()).then(
      refresh,
    );
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, NOTIFICATION_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, pathname, viewing]);

  // Counts from a previous account never show for the next one.
  const counts = state.userId === userId ? state.counts : {};
  return viewing ? { ...counts, [viewing]: 0 } : counts;
}

/** Layout provides its counts here so pages (the admin tabs) can show the same badges. */
export const NotificationsContext = createContext({});
export const useNotificationCounts = () => useContext(NotificationsContext);

/** Accessible name for a link with a badge: "My claims, 2 new" (undefined = use the text). */
export const withNewCount = (label, count) => (count ? `${label}, ${count} new` : undefined);
