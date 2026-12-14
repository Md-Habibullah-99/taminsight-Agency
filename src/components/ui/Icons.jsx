// Shared inline SVG icons. Markup matches what was previously copy-pasted
// across components, so the existing CSS (.svgsprite, .btn_icon, .icon…) applies unchanged.

/** Right arrow used inside every `.btn_cta` button. */
export function ArrowRightIcon({ className = 'svgsprite btn_icon icon' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} width="100%" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M9.33333 4L13.5 8L9.33333 12M13 8H2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

/** Tick used in `.checklist` items. */
export function CheckIcon({ fill = 'white' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 16 16" fill="none" className="svgsprite" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        className="path"
        d="M6.0729 9.7882L12.1823 3.67881C12.5572 3.30391 13.1651 3.30391 13.54 3.67881V3.67881C13.9149 4.05371 13.9149 4.66157 13.54 5.03648L6.78 11.7964C6.38948 12.1869 5.75632 12.1869 5.36579 11.7964L2.67882 9.10942C2.30392 8.73452 2.30391 8.12668 2.67881 7.75177V7.75177C3.05372 7.37685 3.66157 7.37685 4.03648 7.75176L6.0729 9.7882Z"
        fill={fill}
      />
    </svg>
  );
}

/** Eight-point asterisk used in eyebrows and the "work areas" heading. */
export function AsteriskIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 200 200" fill="none" className="svgsprite" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M120 0H80V51.7157L43.4315 15.1472L15.1472 43.4314L51.7158 80H0V120H51.7157L15.1472 156.568L43.4315 184.853L80 148.284V200H120V148.284L156.569 184.853L184.853 156.569L148.284 120H200V80H148.284L184.853 43.4314L156.569 15.1471L120 51.7157V0Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Chevron used by the FAQ accordion. */
export function ChevronDownIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.46967 7.96967C4.73594 7.7034 5.1526 7.6792 5.44621 7.89705L5.53033 7.96967L12 14.439L18.4697 7.96967C18.7359 7.7034 19.1526 7.6792 19.4462 7.89705L19.5303 7.96967C19.7966 8.23594 19.8208 8.6526 19.6029 8.94621L19.5303 9.03033L12.5303 16.0303C12.2641 16.2966 11.8474 16.3208 11.5538 16.1029L11.4697 16.0303L4.46967 9.03033C4.17678 8.73744 4.17678 8.26256 4.46967 7.96967Z"
        fill="currentColor"
      />
    </svg>
  );
}
