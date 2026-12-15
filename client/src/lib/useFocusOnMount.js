import { useEffect, useRef } from 'react';

/**
 * Moves keyboard focus to the returned element when it first renders. Used
 * when a button is replaced by a confirmation form: the button that had focus
 * is gone, and without this a keyboard or screen-reader user is dropped back
 * at the top of the page. The target needs tabIndex={-1} if it isn't focusable.
 */
export function useFocusOnMount() {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
