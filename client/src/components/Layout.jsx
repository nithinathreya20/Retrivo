import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';

const linkClass = ({ isActive }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${
    isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:text-slate-900'
  }`;

/**
 * Role-aware navigation (docs/USER_FLOWS.md §1). Links are added as their pages
 * are built. Hiding a link is only convenience: the server enforces access.
 */
function NavLinks() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);

  if (status === 'loading') return null;

  if (status !== 'authenticated') {
    return (
      <div className="flex items-center gap-1">
        <NavLink to="/login" className={linkClass}>
          Log in
        </NavLink>
        <NavLink to="/register" className={linkClass}>
          Register
        </NavLink>
      </div>
    );
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      // The session is still active on the server; say so instead of hiding it.
      setLogoutError('Logout failed. You are still logged in. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <NavLink to="/browse" className={linkClass}>
        Browse
      </NavLink>
      {user.role === 'USER' && (
        <>
          <NavLink to="/listings/new" end className={linkClass}>
            Report item
          </NavLink>
          <NavLink to="/me/listings" className={linkClass}>
            My listings
          </NavLink>
          <NavLink to="/me/reviews" className={linkClass}>
            Claims to review
          </NavLink>
          <NavLink to="/me/claims" className={linkClass}>
            My claims
          </NavLink>
          <NavLink to="/me/activity" className={linkClass}>
            My activity
          </NavLink>
        </>
      )}
      {user.role === 'ADMIN' && (
        <NavLink to="/admin" className={linkClass}>
          Admin
        </NavLink>
      )}
      <span className="ml-2 hidden text-sm text-slate-500 sm:inline" data-testid="nav-user">
        {user.name}
        {user.role === 'ADMIN' && ' (admin)'}
      </span>
      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="ml-2 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        {loggingOut ? 'Logging out…' : 'Log out'}
      </button>
      {logoutError && (
        <p role="alert" className="ml-2 text-sm text-red-600">
          {logoutError}
        </p>
      )}
    </div>
  );
}

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-indigo-700 focus:shadow"
        >
          Skip to main content
        </a>
        {/* Wraps on narrow screens so the links drop below the logo instead of squeezing it. */}
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
        >
          <Link to="/" className="text-xl font-bold tracking-tight text-indigo-600">
            Retrivo
          </Link>
          <NavLinks />
        </nav>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none"
      >
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 py-4 text-center text-sm text-slate-500">
        Retrivo: privacy-first campus lost and found
      </footer>
    </div>
  );
}
