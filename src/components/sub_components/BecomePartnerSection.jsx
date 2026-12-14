import { Link } from "react-router-dom";
import { ArrowRightIcon } from "../ui/Icons";

/** Full-width "Think we can help?" banner linking to an application form. */
export default function BecomePartnerSection({ text, to = "/affiliate_form" }) {
  return (
    <div className="affiliate-program">
      <div className="affiliate_program__bg"></div>
      <div className="container-large become_our_affiliate_partner_section_content_container-main">
        <div className="section-header is-section-align-left">
          <Link to={to} className="become-affiliate-align-left">
            <div className="become_our_affiliate_partner_section_content_container">
              <div data-scroll-reveal="" className="text-eyebrow">
                <div>Think We Can Help?</div>
              </div>
              <h2 data-scroll-reveal="" className="heading-gradient">
                <div className="btn_content">
                  <div className="weight-bold">{text}</div>
                  <ArrowRightIcon />
                </div>
              </h2>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
