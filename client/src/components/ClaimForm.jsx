import { useState } from 'react';
import { api } from '../lib/api.js';
import { validateClaim } from '../lib/claims.js';
import Alert from './Alert.jsx';
import TextField from './TextField.jsx';
import { useFocusOnMount } from '../lib/useFocusOnMount.js';

/**
 * Claim a FOUND listing (FR-30, US-09). The claimant never sees the finder's
 * private details: they describe the item from memory, and only the finder
 * compares the two. The text goes in the request body, never in the URL.
 */
export default function ClaimForm({ listing, onSubmitted, onCancel }) {
  const [form, setForm] = useState({ identifyingDetails: '', additionalInfo: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useFocusOnMount();

  const update = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const problems = validateClaim(form);
    setErrors(problems);
    if (Object.keys(problems).length) return;

    setBusy(true);
    try {
      await api.post(`/listings/${listing.id}/claims`, {
        identifyingDetails: form.identifyingDetails.trim(),
        additionalInfo: form.additionalInfo.trim() || undefined,
      });
      onSubmitted();
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        Claim this item
      </h2>
      <p className="text-sm text-slate-600">
        Describe details only the owner would know: marks, contents, stickers, the lock screen. Only
        the finder will see this, and they compare it with notes you can&apos;t see. You can submit
        one claim per item, so be specific.
      </p>
      <Alert>{formError}</Alert>
      <TextField
        as="textarea"
        rows={4}
        label="Identifying details"
        value={form.identifyingDetails}
        onChange={update('identifyingDetails')}
        error={errors.identifyingDetails}
        hint="20–1000 characters"
        maxLength={1000}
      />
      <TextField
        as="textarea"
        rows={2}
        label="Additional info (optional)"
        value={form.additionalInfo}
        onChange={update('additionalInfo')}
        error={errors.additionalInfo}
        hint="For example, when and where you lost it. Up to 500 characters."
        maxLength={500}
      />
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {busy ? 'Submitting…' : 'Submit claim'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
