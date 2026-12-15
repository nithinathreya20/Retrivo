import { useCallback, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Updates the URL query string, where each update builds on the previous one
 * even if the page hasn't re-rendered in between.
 *
 * React Router's setSearchParams(fn) passes `fn` the params from the last
 * render. Two updates before the next render (two filters changed in the same
 * frame, or a select change meeting the debounced keyword write) would both
 * start from the same old params, and the second would drop the first one's
 * change. Here, the last params written are kept until the URL catches up.
 *
 * update(fn, options): fn receives a copy of the latest params and returns
 * the next URLSearchParams.
 */
export function useSearchParamsUpdater() {
  const [searchParams, setSearchParams] = useSearchParams();
  const latest = useRef(searchParams);

  // Once a render shows the URL, the URL is the truth again (this also takes in
  // changes from elsewhere, such as Back). A layout effect runs before the
  // browser can deliver another event, so no update sees an outdated value.
  useLayoutEffect(() => {
    latest.current = searchParams;
  }, [searchParams]);

  return useCallback(
    (fn, options) => {
      const next = fn(new URLSearchParams(latest.current));
      latest.current = next;
      setSearchParams(next, options);
    },
    [setSearchParams],
  );
}
