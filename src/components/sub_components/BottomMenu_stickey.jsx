import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { NavHashLink } from 'react-router-hash-link';
import gsap from 'gsap';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

gsap.registerPlugin(ScrollToPlugin);

const SHOW_AFTER_PX = 500;
const HIDDEN_OFFSET_PX = 100; // slide distance (the sticky wrapper is zero-height, so % would be 0)
const SHAPE_TRANSITION_MS = 1000;
const SCROLL_DURATION_S = 1;
const SCROLL_OFFSET_PX = -80;
const CLICK_LOCK_MS = 900; // ignore scroll-spy updates while a click-scroll is running
const MIN_UPDATE_INTERVAL_MS = 120; // hysteresis to reduce flicker

function scrollWithOffset(el) {
  const y = el.getBoundingClientRect().top + window.scrollY + SCROLL_OFFSET_PX;
  // Tell ScrollToTop not to fight this smooth scroll.
  window.__customSmoothScrollActive = true;
  gsap.to(window, {
    duration: SCROLL_DURATION_S,
    scrollTo: { y, autoKill: true },
    ease: 'power2.out',
    onComplete: () => { window.__customSmoothScrollActive = false; },
  });
}

/**
 * Sticky pill menu at the bottom of a page with a sliding "active" shape and scroll-spy.
 * `links`: [{ id, label, also? }] — first entry is the back-to-top icon (see data/sectionNav.js).
 */
export default function BottomMenuSticky({ links: navLinks = [] }) {
  const { pathname } = useLocation();
  const stickyRef = useRef(null);
  const menuRef = useRef(null);
  const shapeRef = useRef(null);
  const shapeBgRef = useRef(null);

  useEffect(() => {
    const sticky = stickyRef.current;
    const menu = menuRef.current;
    const shape = shapeRef.current;
    const shapeBg = shapeBgRef.current;
    if (!sticky || !menu || !shape) return undefined;

    const links = () => Array.from(menu.querySelectorAll('.bottom-menu-link'));
    const linkForId = (id) => menu.querySelector(`a[href$="#${id}"]`);

    // --- Sliding shape behind the active link ---
    // Layout offsets (not getBoundingClientRect) so the GSAP scale used by the
    // show/hide animation can't shrink or shift the shape.
    const positionShape = (link) => {
      shape.style.transform = `translateX(${link.offsetLeft}px)`;
      shape.style.width = `${link.offsetWidth}px`;
    };
    const updateShape = () => {
      menu.querySelectorAll('.bottom-menu-link-bg').forEach((bg) => { bg.style.opacity = '0'; });
      const current = menu.querySelector('.bottom-menu-link.active');
      shape.style.opacity = current ? '1' : '0';
      if (current) positionShape(current);
    };

    if (shapeBg) shapeBg.style.transition = `width ${SHAPE_TRANSITION_MS / 2}ms`;
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    shape.style.transition = `transform ${SHAPE_TRANSITION_MS}ms ${ease}, width ${SHAPE_TRANSITION_MS}ms ${ease}`;
    shape.style.willChange = 'transform, width';

    const classObserver = new MutationObserver(updateShape);
    links().forEach((link) => classObserver.observe(link, { attributes: true, attributeFilter: ['class'] }));

    // --- Show the menu only after scrolling past the hero ---
    gsap.set(sticky, { y: HIDDEN_OFFSET_PX, autoAlpha: 0 });
    // ...and hide it again once the footer comes into view, so it never covers the
    // closing CTA band or the footer.
    const footer = document.querySelector('footer');
    let shown = null;
    const onScroll = () => {
      const footerInView = footer ? footer.getBoundingClientRect().top < window.innerHeight : false;
      const show = window.scrollY > SHOW_AFTER_PX && !footerInView;
      if (show === shown) return;
      shown = show;
      gsap.to(sticky, { y: show ? 0 : HIDDEN_OFFSET_PX, scale: show ? 1 : 0.8, autoAlpha: show ? 1 : 0, duration: 1, ease: 'power3.out' });
    };
    window.addEventListener('scroll', onScroll);

    // Re-check the active section once scrolling settles.
    let scrollEndTimer = null;
    const onScrollEnd = () => {
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(() => sync(), 150);
    };
    window.addEventListener('scroll', onScrollEnd, { passive: true });

    // --- Scroll-spy: mark the link of the section in the middle of the viewport ---
    // Each observed section maps to the menu link it highlights.
    const linkIdBySection = new Map();
    navLinks.forEach(({ id, also = [] }) => [id, ...also].forEach((sid) => linkIdBySection.set(sid, id)));
    const sections = Array.from(linkIdBySection.keys())
      .map((sid) => document.getElementById(sid))
      .filter(Boolean)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const linkIdFor = (el) => linkIdBySection.get(el.id);
    let currentId = null;
    let pendingClickId = null;
    let lockUntil = 0;
    let lastUpdate = 0;

    // Updates skipped by the click lock / flicker throttle are retried, so a fast
    // scroll or jump never leaves the wrong link highlighted.
    let retryTimer = null;
    const retryLater = (ms) => {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => sync(), ms);
    };

    const setActive = (id) => {
      if (!id || currentId === id) return;
      const now = Date.now();
      if (pendingClickId && id !== pendingClickId && now < lockUntil) { retryLater(lockUntil - now + 20); return; }
      if (now - lastUpdate < MIN_UPDATE_INTERVAL_MS) { retryLater(MIN_UPDATE_INTERVAL_MS - (now - lastUpdate) + 20); return; }
      lastUpdate = now;
      currentId = id;
      if (id === pendingClickId) pendingClickId = null;
      links().forEach((l) => l.classList.remove('active'));
      const link = linkForId(id);
      if (link) {
        link.classList.add('active');
        requestAnimationFrame(() => {
          positionShape(link);
          shape.style.opacity = '1';
        });
      }
    };

    const sectionAtViewportMiddle = () => {
      const middle = window.scrollY + window.innerHeight / 2;
      let candidate = sections[0];
      for (const sec of sections) {
        if (sec.getBoundingClientRect().top + window.scrollY <= middle) candidate = sec;
      }
      return candidate;
    };

    const onMenuClick = (e) => {
      const a = e.target.closest('a.bottom-menu-link');
      if (!a) return;
      positionShape(a);
      const href = a.getAttribute('href') || '';
      const hashIndex = href.lastIndexOf('#');
      if (hashIndex >= 0) {
        pendingClickId = href.slice(hashIndex + 1);
        lockUntil = Date.now() + CLICK_LOCK_MS;
      }
    };
    menu.addEventListener('click', onMenuClick);

    const sectionObserver = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      const target = visible.length ? visible[0].target : sectionAtViewportMiddle();
      if (target) setActive(linkIdFor(target));
    }, { rootMargin: '-45% 0px -45% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] });
    sections.forEach((s) => sectionObserver.observe(s));

    const sync = () => {
      const target = sectionAtViewportMiddle();
      if (target) setActive(linkIdFor(target));
      updateShape();
    };
    const initTimeout = setTimeout(sync, 100);
    window.addEventListener('resize', sync);

    return () => {
      clearTimeout(initTimeout);
      clearTimeout(retryTimer);
      clearTimeout(scrollEndTimer);
      classObserver.disconnect();
      sectionObserver.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScrollEnd);
      window.removeEventListener('resize', sync);
      menu.removeEventListener('click', onMenuClick);
    };
  }, [navLinks]);

  return (
    <div className="bottom-menu-sticky" ref={stickyRef}>
      <div className="bottom-menu-wrap">
        <nav className="bottom-menu" ref={menuRef} aria-label="Page sections">
          {navLinks.map(({ id, label }, index) => (
            label ? (
              <NavHashLink key={id} smooth to={`${pathname}#${id}`} className="bottom-menu-link w-inline-block" activeClassName="active" scroll={scrollWithOffset}>
                <p className={`menu_link-text${index === 1 ? '' : ' fw2'}`}>{label}</p>
                <div className="bottom-menu-link-bg"></div>
              </NavHashLink>
            ) : (
              <NavHashLink key={id} smooth to={`${pathname}#${id}`} className="bottom-menu-link is-link-icon w-inline-block" activeClassName="active" scroll={scrollWithOffset} aria-label="Back to top">
                <div className="bottom-menu-link-bg is-link-bg"></div>
                <svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 24 24" fill="none" className="svgsprite svg-s-32" aria-hidden="true">
                  <path
                    d="M5 12.1799L5 9.54258L12.5 4L20 9.54258L20 12.1799L16.5239 9.6044C15.0772 8.53297 14.066 7.7706 13.4902 7.31731L13.4902 19L11.4888 19L11.4888 7.31731C10.7865 7.86676 9.7823 8.62912 8.47612 9.6044L5 12.1799Z"
                    fill="currentColor"
                  />
                </svg>
              </NavHashLink>
            )
          ))}
          <div className="bottom-menu-shape" ref={shapeRef}>
            <div className="bottom-menu-shape-bg" ref={shapeBgRef}></div>
          </div>
        </nav>
      </div>
    </div>
  );
}
