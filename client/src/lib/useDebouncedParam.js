import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

export const SEARCH_DEBOUNCE_MS = 400;

/** Sets or removes `key`, and goes back to page 1 because the results changed. */
export function withParam(params, key, value) {
  const next = new URLSearchParams(params);
  if (value) next.set(key, value);
  else next.delete(key);
  next.delete('page');
  return next;
}

/**
 * A text input bound to one URL query parameter, written to the URL only after
 * the user stops typing for `delay` ms. Every keystroke would otherwise be a
 * request; with this, typing "bottle" is one request.
 *
 * - The URL stays the source of truth: Back, Clear filters or a link that
 *   changes the parameter also update the input.
 * - Debounced writes replace the history entry, so Back skips the keystrokes.
 *   To apply at once (Enter), write the URL directly: the input follows it,
 *   and the pending write is dropped because there is nothing left to change.
 *
 * `updateParams` is the page's useSearchParamsUpdater(), shared with its other
 * filters so a debounced write can't overwrite a filter changed meanwhile.
 *
 * Returns [value, setValue].
 */
export function useDebouncedParam(key, updateParams, delay = SEARCH_DEBOUNCE_MS) {
  const [searchParams] = useSearchParams();
  const urlValue = searchParams.get(key) ?? '';
  const [value, setValue] = useState(urlValue);
  // The URL value the input last agreed with. A different URL value means the
  // URL changed from elsewhere, so the input follows it (adjusting state while
  // rendering, as React recommends, rather than in an effect).
  const [syncedUrlValue, setSyncedUrlValue] = useState(urlValue);
  if (urlValue !== syncedUrlValue) {
    setSyncedUrlValue(urlValue);
    setValue(urlValue);
  }

  useEffect(() => {
    const next = value.trim();
    if (next === urlValue) return undefined;
    const timer = setTimeout(() => {
      // Mark the new URL value as ours first, so the input keeps exactly what
      // was typed (e.g. a trailing space before the next word).
      setSyncedUrlValue(next);
      updateParams((params) => withParam(params, key, next), { replace: true });
    }, delay);
    return () => clearTimeout(timer);
  }, [value, urlValue, key, delay, updateParams]);

  return [value, setValue];
}
