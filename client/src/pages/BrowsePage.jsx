import { useAuth } from '../auth/AuthContext.js';

// Listing search and filters arrive with the listings feature (Phase 2).
export default function BrowsePage() {
  const { user } = useAuth();
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Browse listings</h1>
      <p className="mt-2 text-slate-600">
        Welcome, {user.name}. There are no listings to show yet.
      </p>
    </section>
  );
}
