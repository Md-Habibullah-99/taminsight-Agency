import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';

/**
 * Slide-in mobile menu for the header (GSAP). Returns refs to attach to the
 * navbar top bar, the menu panel, the overlay and the hamburger button.
 */
export default function useNavbarMenu() {
  const topRef = useRef(null);
  const menuRef = useRef(null);
  const overlayRef = useRef(null);
  const hamburgerRef = useRef(null);

  useEffect(() => {
    const navbarTop = topRef.current;
    const navbarMenu = menuRef.current;
    const menuOverlay = overlayRef.current;
    const hamburgerBtn = hamburgerRef.current;
    if (!navbarTop || !navbarMenu || !menuOverlay || !hamburgerBtn) return undefined;

    const navbarLogo = navbarTop.querySelector('.navbar_logo');
    const navbarCta = navbarTop.querySelector('.navbar_cta');
    const menuLinks = navbarMenu.querySelectorAll('.navbar_menu_links .btn_link');
    let isAnimating = false;
    let isOpen = false;

    gsap.set(navbarMenu, { x: '-100%', opacity: 0, rotate: 0, visibility: 'hidden', willChange: 'transform, opacity, visibility' });
    gsap.set(menuOverlay, { opacity: 0, visibility: 'hidden', willChange: 'opacity, visibility' });
    gsap.set(menuLinks, { y: 20, opacity: 0 });

    const animate = (show) => {
      if (isAnimating) return;
      isAnimating = true;
      if (show) {
        navbarMenu.style.visibility = 'visible';
        menuOverlay.style.visibility = 'visible';
        navbarMenu.style.pointerEvents = 'auto';
        menuOverlay.style.pointerEvents = 'auto';
        navbarTop.classList.add('is-fixed');
        gsap.to(navbarMenu, { x: '0%', opacity: 1, rotate: 0, duration: 0.5, ease: 'power3.out' });
        gsap.to(menuOverlay, { opacity: 1, duration: 1, ease: 'power1.out' });
        gsap.to(menuLinks, {
          y: 0, opacity: 1, duration: 0.8, stagger: 0.05, delay: 0.2, ease: 'power1.out',
          onComplete: () => { isAnimating = false; },
        });
      } else {
        gsap.to(navbarMenu, { x: '-100%', opacity: 0, duration: 0.4, ease: 'power2.inOut' });
        gsap.to(menuLinks, { y: 20, opacity: 0, duration: 0.2, stagger: 0.02, ease: 'power1.in' });
        gsap.to(menuOverlay, {
          opacity: 0, duration: 1, ease: 'power1.inOut',
          onComplete: () => {
            navbarMenu.style.pointerEvents = 'none';
            menuOverlay.style.pointerEvents = 'none';
            navbarMenu.style.visibility = 'hidden';
            menuOverlay.style.visibility = 'hidden';
            navbarTop.classList.remove('is-fixed');
            isAnimating = false;
          },
        });
      }
    };

    const setOpen = (open) => {
      isOpen = open;
      animate(open);
      navbarMenu.dataset.open = String(open);
      hamburgerBtn.classList.toggle('is-active', open);
      hamburgerBtn.setAttribute('aria-expanded', String(open));
    };
    const close = () => { if (!isAnimating && isOpen) setOpen(false); };

    const showLogoCta = () => {
      if (navbarLogo && navbarCta) gsap.to([navbarLogo, navbarCta], { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' });
    };
    const hideLogoCta = () => {
      if (navbarLogo && navbarCta) gsap.to([navbarLogo, navbarCta], { opacity: 0, y: -2, duration: 0.5, ease: 'power2.inOut' });
    };

    const onHamburgerClick = () => {
      if (isAnimating) return;
      setOpen(!isOpen);
      const { scrollY } = window;
      if (scrollY !== 0) {
        if (isOpen) showLogoCta();
        else if (scrollY > 10) hideLogoCta();
      }
    };
    const onMenuClick = (e) => {
      if (e.target.closest('.navbar_menu_links a')) close();
    };
    let scrollTimer;
    const onScroll = () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => { if (window.scrollY === 0) showLogoCta(); }, 100);
    };

    hamburgerBtn.setAttribute('aria-expanded', 'false');
    hamburgerBtn.addEventListener('click', onHamburgerClick);
    menuOverlay.addEventListener('click', close);
    navbarMenu.addEventListener('click', onMenuClick);
    window.addEventListener('scroll', onScroll);
    // HashRouter navigation changes the hash; close the menu when that happens.
    window.addEventListener('hashchange', close);

    return () => {
      clearTimeout(scrollTimer);
      hamburgerBtn.removeEventListener('click', onHamburgerClick);
      menuOverlay.removeEventListener('click', close);
      navbarMenu.removeEventListener('click', onMenuClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', close);
    };
  }, []);

  return { topRef, menuRef, overlayRef, hamburgerRef };
}
