/**
 * Shown to the approved claimant while the listing is Claimed or Recovered
 * (FR-37). The server sends `handover` only then; otherwise it is null.
 */
export default function HandoverDetails({ handover }) {
  if (!handover) return null;
  return (
    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
      <p className="font-semibold">How to collect your item</p>
      <p className="mt-1 whitespace-pre-line">{handover.instructions}</p>
      {handover.finder && (
        <p className="mt-2">
          Finder: {handover.finder.name} ·{' '}
          <a className="font-medium underline" href={`mailto:${handover.finder.email}`}>
            {handover.finder.email}
          </a>
        </p>
      )}
    </div>
  );
}
