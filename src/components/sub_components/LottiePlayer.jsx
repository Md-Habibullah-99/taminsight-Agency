import { useEffect, useRef } from 'react';
import { withBase } from '../../utils/withBase';

// Bundled animations from src/data/json_animation, loaded on demand and keyed by file name.
// Used as a fallback when a URL can't be fetched.
const localAnimations = import.meta.glob('/src/data/json_animation/*.json', { import: 'default' });
const localByName = Object.fromEntries(
  Object.entries(localAnimations).map(([path, load]) => [path.split('/').pop(), load]),
);

// lottie-web is large (~300 kB), so it is split into its own chunk and loaded once on first use.
let lottiePromise;
const loadLottie = () => {
  lottiePromise ??= import('lottie-web').then((m) => m.default);
  return lottiePromise;
};

const resolveUrl = (src) => (src.startsWith('/') ? withBase(src) : src);

async function loadAnimationData(src) {
  if (src && typeof src === 'object') return src;
  if (typeof src !== 'string' || !src) return null;

  try {
    const res = await fetch(resolveUrl(src));
    if (res.ok) return await res.json();
  } catch {
    // network error: try the bundled fallback below
  }
  const fallback = localByName[src.split('/').pop()];
  return fallback ? fallback() : null;
}

/**
 * Plays a Lottie animation from a URL, a public/ path, or a JSON object.
 */
export default function LottiePlayer({ src, loop = true, autoplay = true, renderer = 'svg' }) {
  const container = useRef(null);

  useEffect(() => {
    let anim;
    let cancelled = false;

    (async () => {
      const [lottie, animationData] = await Promise.all([loadLottie(), loadAnimationData(src)]);
      if (cancelled || !container.current) return;
      const options = { container: container.current, renderer, loop, autoplay };
      if (animationData) {
        anim = lottie.loadAnimation({ ...options, animationData });
      } else if (typeof src === 'string' && src) {
        // Last resort: let lottie fetch the path itself.
        anim = lottie.loadAnimation({ ...options, path: resolveUrl(src) });
      }
    })();

    return () => {
      cancelled = true;
      anim?.destroy();
    };
  }, [src, loop, autoplay, renderer]);

  return <div ref={container} style={{ width: '100%', height: '100%' }} />;
}
