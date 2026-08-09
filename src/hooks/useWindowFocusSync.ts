/**
 * frontend/src/hooks/useWindowFocusSync.ts
 * 
 * Lightweight hook that triggers a data re-fetch whenever the user 
 * switches back to the CRM browser tab.
 */

import { useEffect } from 'preact/hooks';

export function useWindowFocusSync(onFocus: () => void) {
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        onFocus();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', onFocus);
    };
  }, [onFocus]);
}