import { NavLink, Outlet } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { useNotificationCounts, withNewMark } from '../lib/useNotifications.js';
import NewBadge from '../components/NewBadge.jsx';
import { STATUS_LABEL } from '../lib/listings.js';
import { CLAIM_STATUS_LABEL } from '../lib/claims.js';

/** One labelled group of counts (FR-54). Hidden while loading or on error: it's a summary only. */
function StatRow({ label, counts, labels }) {
  return (
    <div>
      <h2 className="text-sm font-medium text-slate-500">{label}</h2>
      {/* Equal-width tiles that wrap evenly on any screen. */}
      <dl className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
        {Object.entries(counts).map(([status, count]) => (
          <div
            key={status}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm"
          >
            <dt className="truncate text-xs text-slate-500" title={labels[status] ?? status}>
              {labels[status] ?? status}
            </dt>
            <dd className="text-lg font-semibold">{count}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const tabClass = ({ isActive }) =>
  `-mb-px inline-flex items-center border-b-2 px-4 py-2 text-sm font-medium ${
    isActive
      ? 'border-brand-600 text-brand-700'
      : 'border-transparent text-slate-600 hover:text-slate-900'
  }`;

/**
 * The admin area (FR-50 to FR-57). Three tabs, each its own URL so they can be
 * bookmarked and work with Back: Listings (/admin), Activity
 * (/admin/activity) and Users (/admin/users). The tabs are ordinary links, so Tab and Enter work as
 * everywhere else. Admins see statuses and who is involved, never private
 * details or verification text (A9): the server doesn't send them.
 */
export default function AdminPage() {
  const overview = useApiQuery('/admin/overview');
  const counts = useNotificationCounts();
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <p className="mt-1 text-sm text-slate-600">
        Statuses and the people involved only. Private details, claim text and handover instructions
        are never shown to moderators.
      </p>
      {overview.status === 'ready' && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2" aria-label="Overview">
          <StatRow label="Listings" counts={overview.data.listings} labels={STATUS_LABEL} />
          <StatRow label="Claims" counts={overview.data.claims} labels={CLAIM_STATUS_LABEL} />
        </div>
      )}
      <nav aria-label="Admin sections" className="mt-4 flex gap-2 border-b border-slate-200">
        <NavLink to="/admin" end className={tabClass}>
          Listings
        </NavLink>
        <NavLink
          to="/admin/activity"
          className={tabClass}
          aria-label={withNewMark('Activity', counts.admin)}
        >
          Activity
          <NewBadge count={counts.admin} />
        </NavLink>
        <NavLink to="/admin/users" className={tabClass}>
          Users
        </NavLink>
      </nav>
      <div className="mt-6">
        <Outlet />
      </div>
    </section>
  );
}
