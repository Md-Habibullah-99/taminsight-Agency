import { useEffect } from 'react';
import AOS from 'aos';
import 'aos/dist/aos.css';

/**
 * Initialise Animate On Scroll (AOS). Safe to call from several components:
 * AOS.init is idempotent and picks up newly rendered [data-aos] elements.
 */
export default function useAOS({ duration = 800, once = true } = {}) {
  useEffect(() => {
    AOS.init({ duration, once });
    return () => {
      try {
        AOS.refreshHard();
      } catch {
        /* AOS may already be torn down */
      }
    };
  }, [duration, once]);
}
