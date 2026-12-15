import { useId, useState } from 'react';
import TextField from './TextField.jsx';
import Alert from './Alert.jsx';
import { earliestEventDate, localDateString, validateListing } from '../lib/listings.js';

/**
 * Report and edit form (USER_FLOWS §3.1). Public fields and the private
 * section are visually separate, with guidance on what belongs where (FR-11).
 * `onSubmit(form)` should throw the ApiError on failure; its field errors are
 * shown next to the fields (FR-62). Pass `savedDate` when editing (see
 * validateListing).
 */
export default function ListingForm({
  type,
  initial,
  savedDate,
  categories,
  locationSuggestions = [],
  submitLabel,
  submittingLabel,
  onSubmit,
  onCancel,
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const suggestionsId = useId();

  const update = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateListing(form, type, { savedDate });
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      await onSubmit(form);
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
      setSubmitting(false);
    }
  }

  const dateLabel = type === 'FOUND' ? 'Date found' : 'Date lost';
  // When editing, the picker must still allow the stored date, even if it is
  // now older than the 365-day window.
  const earliest = earliestEventDate();
  const minDate = savedDate && savedDate < earliest ? savedDate : earliest;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Alert>{formError}</Alert>

      <fieldset className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
        <legend className="px-1 text-sm font-semibold text-slate-900">Public details</legend>
        <p className="text-sm text-slate-500">
          Everyone signed in can see these. Describe the item generally. Don&apos;t include serial
          numbers, names, card numbers or unique marks.
        </p>
        <TextField
          label="Title"
          value={form.title}
          onChange={update('title')}
          error={errors.title}
          maxLength={100}
          placeholder="e.g. Black backpack"
        />
        <TextField
          as="select"
          label="Category"
          value={form.category}
          onChange={update('category')}
          error={errors.category}
        >
          <option value="">Choose a category</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </TextField>
        <TextField
          as="textarea"
          rows={4}
          label="Description"
          value={form.description}
          onChange={update('description')}
          error={errors.description}
          maxLength={1000}
        />
        <TextField
          label="Location"
          value={form.location}
          onChange={update('location')}
          error={errors.location}
          maxLength={120}
          hint="Where it was lost or found, e.g. Library, 2nd floor."
          list={locationSuggestions.length ? suggestionsId : undefined}
        />
        {locationSuggestions.length > 0 && (
          <datalist id={suggestionsId}>
            {locationSuggestions.map((place) => (
              <option key={place} value={place} />
            ))}
          </datalist>
        )}
        <TextField
          type="date"
          label={dateLabel}
          value={form.eventDate}
          onChange={update('eventDate')}
          error={errors.eventDate}
          min={minDate}
          max={localDateString()}
        />
      </fieldset>

      {type === 'FOUND' && (
        <fieldset className="space-y-3 rounded-lg border-2 border-amber-300 bg-amber-50 p-4">
          <legend className="px-1 text-sm font-semibold text-amber-900">
            <span aria-hidden="true">🔒 </span>Private details: only you will see this
          </legend>
          <p className="text-sm text-amber-900">
            Note details only the real owner would know, such as contents, stickers, wallpaper or
            damage. Claimants must describe these without seeing them, so you can check who the
            owner is.
          </p>
          <TextField
            as="textarea"
            rows={4}
            label="Private details"
            value={form.privateDetails}
            onChange={update('privateDetails')}
            error={errors.privateDetails}
            maxLength={1000}
          />
        </fieldset>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {submitting ? submittingLabel : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
