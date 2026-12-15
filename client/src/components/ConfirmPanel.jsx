import { useState } from 'react';
import Alert from './Alert.jsx';
import { useFocusOnMount } from '../lib/useFocusOnMount.js';

/**
 * An inline confirmation step for an action that can't be undone. While
 * `onConfirm` runs the buttons are disabled, so a double click sends one
 * request. It may return false to stay open (e.g. after showing a field
 * error); a thrown error's message is shown in place.
 */
export default function ConfirmPanel({
  title,
  children,
  confirmLabel,
  busyLabel,
  tone = 'indigo',
  onConfirm,
  onCancel,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const headingRef = useFocusOnMount();

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if ((await onConfirm()) === false) setBusy(false);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const button =
    tone === 'red' ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700';
  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
    >
      <h3 ref={headingRef} tabIndex={-1} className="font-semibold focus:outline-none">
        {title}
      </h3>
      {children}
      <Alert>{error}</Alert>
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={busy}
          className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${button}`}
        >
          {busy ? busyLabel : confirmLabel}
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
