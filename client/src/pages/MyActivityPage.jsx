import ActivityList from '../components/ActivityList.jsx';

/** My activity (FR-41, US-14): what happened to my listings and claims, newest first. */
export default function MyActivityPage() {
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">My activity</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">
        What happened to your listings and claims, newest first.
      </p>
      <ActivityList path="/activity/mine" emptyText="Nothing has happened yet." />
    </section>
  );
}
