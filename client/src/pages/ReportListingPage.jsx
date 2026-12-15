import { useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../lib/api.js';
import { useReference } from '../lib/useReference.js';
import { emptyListingForm, toListingPayload } from '../lib/listings.js';
import ListingForm from '../components/ListingForm.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

const CHOICES = [
  { type: 'LOST', label: 'I lost something' },
  { type: 'FOUND', label: 'I found something' },
];

/** Report a lost or found item (US-04, US-05). ?type=LOST|FOUND picks the form. */
export default function ReportListingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: reference, error } = useReference();
  const type = searchParams.get('type') === 'LOST' ? 'LOST' : 'FOUND';
  const choiceRefs = useRef({});

  // Radio-group keyboard pattern: one Tab stop, arrow keys move the choice.
  function handleChoiceKey(event, index) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = CHOICES[(index + step + CHOICES.length) % CHOICES.length];
    setSearchParams({ type: next.type }, { replace: true });
    choiceRefs.current[next.type]?.focus();
  }

  async function handleSubmit(form) {
    const { listing } = await api.post('/listings', { type, ...toListingPayload(form, type) });
    navigate(`/listings/${listing.id}`, { replace: true });
  }

  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Report an item</h1>

      <div role="radiogroup" aria-label="What happened?" className="mt-4 grid grid-cols-2 gap-3">
        {CHOICES.map((choice, index) => (
          <button
            key={choice.type}
            ref={(element) => {
              choiceRefs.current[choice.type] = element;
            }}
            type="button"
            role="radio"
            aria-checked={type === choice.type}
            tabIndex={type === choice.type ? 0 : -1}
            onKeyDown={(event) => handleChoiceKey(event, index)}
            onClick={() => setSearchParams({ type: choice.type }, { replace: true })}
            className={`rounded-lg border-2 px-4 py-3 text-left font-medium ${
              type === choice.type
                ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
            }`}
          >
            {choice.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-slate-600">
        {type === 'FOUND'
          ? 'The owner can claim a found item by describing details only they would know.'
          : 'A lost-item report is a notice. Anyone who finds it reports it as a found item, and you claim that report.'}
      </p>

      <div className="mt-6">
        {error && <ErrorState message="Could not load categories." />}
        {!error && !reference && <Spinner />}
        {reference && (
          <ListingForm
            // A fresh form per type, so private details never carry over to a LOST report.
            key={type}
            type={type}
            initial={emptyListingForm}
            categories={reference.categories}
            locationSuggestions={reference.locationSuggestions}
            submitLabel={type === 'FOUND' ? 'Report found item' : 'Report lost item'}
            submittingLabel="Reporting…"
            onSubmit={handleSubmit}
          />
        )}
      </div>
    </section>
  );
}
