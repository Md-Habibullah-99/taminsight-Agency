import PartnerCard from "../sub_components/PartnerCard";
import BecomeButton from "../sub_components/BecomeAffiliateButton";
import { PLACEHOLDER_URL } from "../../data/site";

const TIERS = [
  {
    title: "Star",
    frequency: "Bi-Weekly Withdrawal",
    percent: "5 %",
    features: ["Solo Project Enrollment", "5% Commission", "Discount Code"],
  },
  {
    title: "Champion",
    frequency: "Weekly Withdrawal",
    percent: "10 %",
    features: ["Monthly Project Enrollment", "8% Commission", "10% Discount Code"],
  },
  {
    title: "Legacy",
    frequency: "24/7 Withdrawal",
    percent: "15 %",
    features: ["Yearly Project Enrollment", "10% Commission", "15% Discount Code"],
  },
];

export default function Program() {
  return (
    <div className="affiliate-program affiliate-program_container" id="program">
      <div className="affiliate_program__bg"></div>
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="section-header">
            <div className="section_header_wrapper">
              <div data-scroll-reveal="" className="text-eyebrow is-process">
                <div>AFFILIATE PROGRAM</div>
              </div>
              <h1 data-scroll-reveal="" className="heading-gradient is-bg-cream">
                <span className="newline">How Our Affiliate Model </span>
                <span className="newline">Works</span>
              </h1>
              <div className="program-title-description">
                Join our Affiliate Program, refer your unique link to your community, and enjoy your commissions from the moment a client joins Taminsight subscription plan
              </div>
            </div>
          </div>

          <div className="affiliate-partner-cart-container">
            {TIERS.map((tier) => <PartnerCard key={tier.title} {...tier} />)}
            <PartnerCard isLast title="Become Our Taminsight Partner">
              Join as Our Partner and Earn Upto <span className="highlight">40%</span> Recurring Profit
              <br /><br /><br /><br />{' '}
              <a href={PLACEHOLDER_URL} target="_blank" rel="noopener noreferrer">Learn more</a>
            </PartnerCard>
          </div>
        </div>
        <div className="affiliate-partner-bottom-button-container">
          <BecomeButton />
        </div>
      </div>
    </div>
  );
}
