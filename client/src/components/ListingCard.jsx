import { Link } from 'react-router';
import { StatusBadge, TypeBadge } from './Badges.jsx';
import { formatCalendarDate } from '../lib/listings.js';

/** Public fields only: listings arrive from the server without private details or reporter. */
export default function ListingCard({ listing }) {
  return (
    <li>
      <Link
        to={`/listings/${listing.id}`}
        className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300 hover:shadow focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge type={listing.type} />
          <StatusBadge status={listing.status} />
          {/* Only the creator's listings carry this count (FR-17, R-6). */}
          {listing.pendingClaimCount > 0 && (
            <span className="text-xs font-medium text-amber-800">
              {listing.pendingClaimCount} pending{' '}
              {listing.pendingClaimCount === 1 ? 'claim' : 'claims'}
            </span>
          )}
        </div>
        <h2 className="mt-3 font-semibold text-slate-900">{listing.title}</h2>
        <p className="mt-1 line-clamp-2 text-sm text-slate-600">{listing.description}</p>
        <dl className="mt-auto grid grid-cols-[auto_1fr] gap-x-2 pt-3 text-xs text-slate-500">
          <dt>Category</dt>
          <dd>{listing.category}</dd>
          <dt>Where</dt>
          <dd className="truncate">{listing.location}</dd>
          <dt>{listing.type === 'FOUND' ? 'Found' : 'Lost'}</dt>
          <dd>{formatCalendarDate(listing.eventDate)}</dd>
        </dl>
      </Link>
    </li>
  );
}
