import { useEffect, useRef, useCallback } from 'react';
import { useBlocker } from 'react-router-dom';

const DEFAULT_MESSAGE = 'Changes made will not be saved. Leave anyway?';

/**
 * Displays a native browser top confirmation dialog on tab reload/close and on
 * in-app navigation when `isDirty` is true, unless `allowNextNavigation()` is called first.
 */
export function useUnsavedChangesWarning(isDirty, message = DEFAULT_MESSAGE) {
  const isDirtyRef = useRef(Boolean(isDirty));
  const bypassRef = useRef(false);
  const handlingBlockRef = useRef(false);

  useEffect(() => {
    isDirtyRef.current = Boolean(isDirty);
    if (!isDirty) {
      bypassRef.current = false;
    }
  }, [isDirty]);

  const allowNextNavigation = useCallback(() => {
    bypassRef.current = true;
  }, []);

  useEffect(() => {
    if (!isDirty) return undefined;

    const handleBeforeUnload = (event) => {
      if (bypassRef.current) return undefined;
      event.preventDefault();
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, message]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (bypassRef.current || !isDirtyRef.current) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (blocker.state !== 'blocked') {
      handlingBlockRef.current = false;
      return;
    }
    if (handlingBlockRef.current) return;
    handlingBlockRef.current = true;

    if (bypassRef.current) {
      blocker.proceed();
      return;
    }

    const confirmed = window.confirm(message);
    if (confirmed) {
      bypassRef.current = true;
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker, message]);

  return { allowNextNavigation };
}
