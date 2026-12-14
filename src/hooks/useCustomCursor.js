import { useEffect, useRef } from 'react';

// Sections with a dark background: the cursor dot turns white over them.
const DARK_SECTIONS = '.intro, .pricing_card, .footer-primary';
// Hovering this container shows a "copy" tooltip next to the cursor.
const COPY_EMAIL_AREA = '.footer-primary-up-container';

/**
 * Custom cursor: a dot that follows the mouse plus two trailing outlines.
 * Also shows the "copy" / "Email Copied" tooltip over the footer email.
 * Returns refs for the three cursor elements rendered by Layout.
 */
export default function useCustomCursor() {
  const dotRef = useRef(null);
  const outlineRef = useRef(null);
  const outerOutlineRef = useRef(null);
  const tooltipRef = useRef(null);

  useEffect(() => {
    const dot = dotRef.current;
    const outline = outlineRef.current;
    const outerOutline = outerOutlineRef.current;
    const tooltip = tooltipRef.current;
    let tooltipTimeout;
    let clickTimeout;

    const showTooltip = (text) => {
      if (!tooltip) return;
      tooltip.textContent = text;
      tooltip.style.display = 'block';
    };
    const hideTooltip = () => { if (tooltip) tooltip.style.display = 'none'; };

    const onMouseMove = (e) => {
      const { clientX: x, clientY: y } = e;
      if (dot) {
        dot.style.left = `${x}px`;
        dot.style.top = `${y}px`;
        const overDark = e.target instanceof Element && e.target.closest(DARK_SECTIONS);
        dot.style.backgroundColor = overDark ? 'white' : 'black';
      }
      outline?.animate({ left: `${x}px`, top: `${y}px` }, { duration: 500, fill: 'forwards' });
      outerOutline?.animate({ left: `${x}px`, top: `${y}px` }, { duration: 1000, fill: 'forwards' });
    };

    const onClick = () => {
      if (!outline) return;
      outline.style.height = '20px';
      outline.style.width = '20px';
      clearTimeout(clickTimeout);
      clickTimeout = setTimeout(() => {
        outline.style.height = '30px';
        outline.style.width = '30px';
      }, 50);
    };

    const inCopyArea = (e) => e.target instanceof Element && e.target.closest(COPY_EMAIL_AREA);
    const onMouseOver = (e) => { if (inCopyArea(e)) showTooltip('copy'); };
    const onMouseOut = (e) => {
      if (!inCopyArea(e)) return;
      clearTimeout(tooltipTimeout);
      hideTooltip();
    };
    const onMouseDown = (e) => {
      if (!inCopyArea(e)) return;
      showTooltip('Email Copied');
      clearTimeout(tooltipTimeout);
      tooltipTimeout = setTimeout(() => showTooltip('copy'), 1000);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('click', onClick);
    document.addEventListener('mouseover', onMouseOver);
    document.addEventListener('mouseout', onMouseOut);
    document.addEventListener('mousedown', onMouseDown);

    return () => {
      clearTimeout(tooltipTimeout);
      clearTimeout(clickTimeout);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('click', onClick);
      document.removeEventListener('mouseover', onMouseOver);
      document.removeEventListener('mouseout', onMouseOut);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  return { dotRef, outlineRef, outerOutlineRef, tooltipRef };
}
