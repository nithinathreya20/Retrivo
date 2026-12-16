import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../lib/api.js';
import { useListing, usePrivateDetails } from '../lib/useListing.js';
import { useReference } from '../lib/useReference.js';
import { changedFields, toListingPayload } from '../lib/listings.js';
import ListingForm from '../components/ListingForm.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';
import NotFoundPage from './NotFoundPage.jsx';

/** Edit (FR-13): creator only, while the listing is Open and has no claims (R-4). The server enforces all three. */
export default function EditListingPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { status, listing, isOwner, error, reload } = useListing(id);
  const isFound = listing?.type === 'FOUND';
  const priv = usePrivateDetails(id, status === 'ready' && isOwner && isFound);
  const { data: reference, error: referenceError } = useReference();

  if (status === 'not-found' || (status === 'ready' && !isOwner)) return <NotFoundPage />;
  if (status === 'error') return <ErrorState message={error.message} onRetry={reload} />;
  if (referenceError) return <ErrorState message="Could not load categories." />;
  if (status === 'loading' || !reference || (isFound && priv.status !== 'ready')) {
    if (priv.status === 'error') return <ErrorState message="Could not load private details." />;
    return <Spinner label="Loading listing…" />;
  }

  // R-4 (Code0 CL-2): once any claim exists the server refuses edits, so say so
  // here instead of letting the user fill in the form and get a 409 on save.
  const locked = listing.status === 'OPEN' && listing.claimCount > 0;
  if (listing.status !== 'OPEN' || locked) {
    return (
      <section className="mx-auto max-w-md text-center">
        <h1 className="text-2xl font-semibold">This listing can&apos;t be edited</h1>
        <p className="mt-2 text-slate-600">
          {locked
            ? 'Someone has already claimed this item, so its details are locked. This keeps the private details from being changed to match a claim.'
            : 'Only open listings can be edited.'}
        </p>
        <Link to={`/listings/${id}`} className="mt-4 inline-block text-indigo-600 hover:underline">
          Back to the listing
        </Link>
      </section>
    );
  }

  const initial = {
    title: listing.title,
    description: listing.description,
    category: listing.category,
    location: listing.location,
    eventDate: listing.eventDate,
    privateDetails: priv.privateDetails ?? '',
  };

  async function handleSubmit(form) {
    const changes = changedFields(initial, toListingPayload(form, listing.type));
    if (Object.keys(changes).length) await api.patch(`/listings/${id}`, changes);
    navigate(`/listings/${id}`, { replace: true });
  }

  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Edit listing</h1>
      <p className="mt-1 text-sm text-slate-600">
        {listing.type === 'FOUND' ? 'Found item' : 'Lost item'}. The type can&apos;t be changed.
      </p>
      <div className="mt-6">
        <ListingForm
          type={listing.type}
          initial={initial}
          savedDate={listing.eventDate}
          categories={reference.categories}
          locationSuggestions={reference.locationSuggestions}
          submitLabel="Save changes"
          submittingLabel="Saving…"
          onSubmit={handleSubmit}
          onCancel={() => navigate(`/listings/${id}`)}
        />
      </div>
    </section>
  );
}
