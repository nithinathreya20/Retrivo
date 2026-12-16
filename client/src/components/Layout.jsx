import { Link, NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { NotificationsContext, useNotifications, withNewMark } from '../lib/useNotifications.js';
import AccountMenu from './AccountMenu.jsx';
import NewBadge from './NewBadge.jsx';

const linkClass = ({ isActive }) =>
  `inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium ${
    isActive
      ? 'bg-brand-50 text-brand-700'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

/**
 * Role-aware navigation (docs/ARCHITECTURE.md §6.1), kept to a few items so it fits
 * one row on any screen: Browse, then Report item (USER) or Admin (ADMIN), then
 * the account menu holding the user's own pages. Hiding a link is only
 * convenience: the server enforces access.
 */
function NavLinks({ counts }) {
  const { status, user } = useAuth();

  if (status === 'loading') return null;

  if (status !== 'authenticated') {
    return (
      <div className="flex items-center gap-1 sm:gap-2">
        <NavLink to="/login" className={linkClass}>
          Log in
        </NavLink>
        <NavLink
          to="/register"
          className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
        >
          Register
        </NavLink>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <NavLink to="/browse" className={linkClass}>
        Browse
      </NavLink>
      {user.role === 'ADMIN' && (
        <NavLink to="/admin" className={linkClass} aria-label={withNewMark('Admin', counts.admin)}>
          Admin
          <NewBadge count={counts.admin} />
        </NavLink>
      )}
      {user.role === 'USER' && (
        <NavLink
          to="/listings/new"
          end
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 sm:px-3"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
          </svg>
          {/* Icon only on phones; the text stays the link's accessible name. */}
          <span className="sr-only sm:not-sr-only">Report item</span>
        </NavLink>
      )}
      <AccountMenu counts={counts} />
    </div>
  );
}

export default function Layout() {
  const { status, user } = useAuth();
  const counts = useNotifications(status === 'authenticated' ? user.id : null);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-brand-700 focus:shadow"
        >
          Skip to main content
        </a>
        <nav
          aria-label="Main"
          className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4"
        >
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 text-xl font-bold tracking-tight text-brand-900"
          >
            <img src="/logo-mark.svg" alt="" className="h-8 w-auto" />
            Retrivo
          </Link>
          <NavLinks counts={counts} />
        </nav>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none sm:py-8"
      >
        <NotificationsContext.Provider value={counts}>
          <Outlet />
        </NotificationsContext.Provider>
      </main>
      <footer className="border-t border-slate-200 bg-white px-4 py-5 text-center text-sm text-slate-500">
        <img src="/logo-mark.svg" alt="" className="mr-1.5 inline h-4 w-auto align-[-2px]" />
        <span className="font-semibold text-slate-700">Retrivo</span> · privacy-first campus lost
        and found
      </footer>
    </div>
  );
}
