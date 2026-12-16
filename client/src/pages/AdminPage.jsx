import { NavLink, Outlet } from 'react-router';

const tabClass = ({ isActive }) =>
  `-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
    isActive
      ? 'border-indigo-600 text-indigo-700'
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
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <p className="mt-1 text-sm text-slate-600">
        Statuses and the people involved only. Private details, claim text and handover instructions
        are never shown to moderators.
      </p>
      <nav aria-label="Admin sections" className="mt-4 flex gap-2 border-b border-slate-200">
        <NavLink to="/admin" end className={tabClass}>
          Listings
        </NavLink>
        <NavLink to="/admin/activity" className={tabClass}>
          Activity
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
