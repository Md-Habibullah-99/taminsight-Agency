import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Scrolls window to top whenever the route changes.
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation()

  useEffect(() => {
    // A GSAP smooth scroll (bottom menu) is running: don't interrupt it.
    if (window.__customSmoothScrollActive) return

    // Router hashes look like "#/route"; only element ids like "#section" are scroll targets.
    if (hash && !hash.startsWith('#/')) {
      try {
        const el = document.querySelector(hash)
        if (el) {
          el.scrollIntoView({ behavior: 'auto', block: 'start' })
          return
        }
      } catch {
        // invalid selector: fall through to top
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname, hash, key])

  return null
}
