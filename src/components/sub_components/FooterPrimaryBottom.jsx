import { Link } from 'react-router-dom';
import Logo from '../ui/Logo';
import AiSummaryLinks from './AiSummaryLinks';
import { withBase } from '../../utils/withBase.js';
import { ADDRESS_LINES, COMPANY_DECK_URL, SOCIAL_LINKS, CONTACT_LINKS } from '../../data/site.js';

const external = { target: '_blank', rel: 'noopener noreferrer' };

function FooterColumn({ title, className, children }) {
  return (
    <div className={`footer-primary-right-elements ${className}`}>
      <div className="footer-primary-right-title">
        <p>{title}</p>
      </div>
      {children}
    </div>
  );
}

export default function FooterPrimaryBottom() {
  return (
    <div className="footer-primary_Bottom_container">
      <div className="footer-primary-left">
        <div className="footer-primary-left_content">
          <Link to="/" className="footer-primary-left_logo_aTag w-inline-block">
            <Logo color="#F2F2F2" />
          </Link>
        </div>
        <div className="footer-primary-left_content">
          <a href={COMPANY_DECK_URL} {...external}>
            <div className="company-deck">
              <div className="company-deck-button">
                <img
                  src={withBase('/images/footerElements/footerPrimaryArrow/arrow-down.svg')}
                  alt=""
                  className="company-deck-icon"
                />
              </div>
              <div className="company-deck-button-element-container">
                <div className="company-deck-button-title">Company Deck</div>
              </div>
            </div>
          </a>
        </div>
        <AiSummaryLinks />
      </div>

      <div className="footer-primary-bottom-hr"></div>

      <div className="footer-primary-right">
        <FooterColumn title="Contact" className="footer-social__media">
          {CONTACT_LINKS.map(({ label, href }) => (
            <div key={label} className="social-link footer-right-content-elements">
              <a href={href} {...external}>{label}</a>
            </div>
          ))}
        </FooterColumn>
        
        <FooterColumn title="Social" className="footer-social__media">
          {SOCIAL_LINKS.map(({ label, href }) => (
            <div key={label} className="social-link footer-right-content-elements">
              <a href={href} {...external}>{label}</a>
            </div>
          ))}
        </FooterColumn>

        <FooterColumn title="More" className="footer-terms_and_policies">
          {/* TODO: point Terms / Privacy at real pages once they exist. */}
          <div className="footer-right-content-elements"><a href="#">Terms</a></div>
          <div className="footer-right-content-elements"><a href="#">Privacy</a></div>
          <div className="footer-right-content-elements"><Link to="/affiliate">Affiliate</Link></div>
          <div className="footer-right-content-elements"><Link to="/partnership">Partnership</Link></div>
        </FooterColumn>

        <FooterColumn title="Address" className="footer-address">
          {ADDRESS_LINES.map((line) => (
            <div key={line} className="footer-right-content-elements footer-address-elements">
              <span>{line}</span>
            </div>
          ))}
        </FooterColumn>
      </div>
    </div>
  );
}
