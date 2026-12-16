import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { useAuth } from './AuthContext.js';
import { safeNextPath } from '../lib/validation.js';
import Spinner from '../components/Spinner.jsx';

/**
 * Protected routes (FR-60). While the session check is pending this shows a
 * loading state instead of redirecting, so a refresh doesn't bounce a signed-in
 * user to /login. `roles` limits the route to those roles. This is for
 * navigation only: the server enforces every permission itself (NFR-S4).
 */
export function RequireAuth({ roles }) {
  const { status, user, endedBy } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Spinner label="Checking your session…" />;
  // After an intentional logout, go to the login page (USER_FLOWS §2.3).
  if (status !== 'authenticated' && endedBy === 'logout') return <Navigate to="/login" replace />;
  if (status !== 'authenticated') {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <section className="mx-auto max-w-md text-center">
        <h1 className="text-2xl font-semibold">Not available</h1>
        <p className="mt-2 text-slate-600">Your account doesn't have access to this page.</p>
      </section>
    );
  }
  return <Outlet />;
}

/** Login and register: a signed-in user goes to `next` (if safe) or Browse. */
export function PublicOnly() {
  const { status } = useAuth();
  const [searchParams] = useSearchParams();

  if (status === 'loading') return <Spinner label="Checking your session…" />;
  if (status === 'authenticated') {
    return <Navigate to={safeNextPath(searchParams.get('next'))} replace />;
  }
  return <Outlet />;
}
