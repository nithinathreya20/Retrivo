import { useId, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { withNewMark } from '../lib/useNotifications.js';
import NewBadge from './NewBadge.jsx';

const USER_LINKS = [
  { to: '/me/listings', label: 'My listings' },
  { to: '/me/reviews', label: 'Claims to review', section: 'reviews' },
  { to: '/me/claims', label: 'My claims', section: 'claims' },
  { to: '/me/activity', label: 'My activity', section: 'activity' },
];

const itemClass = ({ isActive }) =>
  `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100'
  }`;

/**
 * The signed-in user's own pages and Log out, behind one button so the header
 * stays short on every screen size. A disclosure (button + list of links), not
 * an ARIA menu: Tab moves through the links as everywhere else. Closes on
 * Escape (focus back on the button), on a click outside, when focus leaves it,
 * and when a link is followed. The button shows a red dot when any section inside has something new.
 */
export default function AccountMenu({ counts }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const panelId = useId();
  const buttonRef = useRef(null);

  const links = user.role === 'USER' ? USER_LINKS : [];
  const menuLabel = `Account menu for ${user.name}`;
  const total = links.reduce((sum, link) => sum + (counts[link.section] ?? 0), 0);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      // The session is still active on the server; say so instead of hiding it.
      setLogoutError('Logout failed. You are still logged in. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={withNewMark(menuLabel, total) ?? menuLabel}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pr-2 pl-1 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 sm:pr-3"
      >
        <span
          aria-hidden="true"
          className="relative flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white"
        >
          {user.name.trim().charAt(0).toUpperCase()}
          {total > 0 && (
            <span
              data-testid="account-badge"
              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-600 ring-2 ring-white"
            />
          )}
        </span>
        <span className="hidden max-w-32 truncate sm:inline" data-testid="nav-user">
          {user.name}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      <div
        id={panelId}
        hidden={!open}
        // Following a link closes the menu; the button keeps it open.
        onClick={(event) => {
          if (event.target.closest('a')) setOpen(false);
        }}
        className="absolute right-0 z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
      >
        <div className="border-b border-slate-100 px-3 pt-2 pb-3">
          <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
          {user.role === 'ADMIN' && (
            <span className="mt-1.5 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
              Administrator
            </span>
          )}
        </div>

        {links.length > 0 && (
          <ul className="space-y-0.5 border-b border-slate-100 py-2">
            {links.map(({ to, label, section }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={itemClass}
                  aria-label={section ? withNewMark(label, counts[section]) : undefined}
                >
                  {label}
                  <NewBadge count={section ? counts[section] : 0} />
                </NavLink>
              </li>
            ))}
          </ul>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
          {logoutError && (
            <p role="alert" className="px-3 pb-2 text-sm text-red-600">
              {logoutError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
