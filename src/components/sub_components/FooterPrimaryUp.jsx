import { useEffect, useRef, useState } from 'react';
import { withBase } from '../../utils/withBase.js';
import { copyToClipboard, isMobileDevice } from '../../utils/clipboard.js';
import { CONTACT_EMAIL } from '../../data/site.js';

const arrow = withBase('/images/footerElements/footerPrimaryArrow/right-arrow-icon.png');

/** "Click > Copy > Contact" band: clicking anywhere copies the contact email. */
export default function FooterPrimaryUp() {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef();

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  const handleClick = (event) => {
    event.preventDefault();
    copyToClipboard(CONTACT_EMAIL);
    // On touch devices there is no cursor tooltip, so show an inline confirmation.
    if (isMobileDevice()) {
      setCopied(true);
      clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 1000);
    }
  };

  return (
    <div
      className={`footer-primary-up-container${copied ? ' copied-tooltip' : ''}`}
      data-tooltip={copied ? 'Email Copied!' : undefined}
      onClick={handleClick}
      style={{ cursor: 'pointer' }}
    >
      <div className="footer-primary-up">
        <div className="footer-primary-up_title">
          <p className="footer-primary-up-title_header">
            Click<img src={arrow} alt="" className="footer-primary-up-title_header_arrow" />
            Copy<img src={arrow} alt="" className="footer-primary-up-title_header_arrow" />
            Contact
          </p>
        </div>
        <h2 className="title title__main">
          <a className="email-link-click-to-copy" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </h2>
      </div>
    </div>
  );
}
