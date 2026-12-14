import { useEffect } from 'react';

/** Reload when the page is restored from the back/forward cache so GSAP/AOS state is fresh. */
export default function useReloadOnBfcacheRestore() {
  useEffect(() => {
    const onPageShow = (event) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);
}
