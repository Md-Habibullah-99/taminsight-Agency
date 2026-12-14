import Checklist from '../ui/Checklist';

/**
 * Affiliate tier card (.pricing_card).
 * - title, frequency, percent, features (strings)
 * - isLast: renders the "become a partner" variant, whose body is `children`
 */
export default function PartnerCard({ title, frequency, percent, features = [], isLast = false, children }) {
  if (isLast) {
    return (
      <div className="pricing_card affiliate-partner-card">
        <div className="partner-cart-top-elements">
          <h5 className="partner-card-last-option-title">{title}</h5>
        </div>
        <h6 className="partner-card-last-option-description">{children}</h6>
      </div>
    );
  }

  return (
    <div className="pricing_card affiliate-partner-card">
      <div className="partner-cart-top-elements">
        <h4 className="partner-card-max-element">{title}</h4>
        {frequency && <h6>{frequency}</h6>}
        {percent && <h4 className="partner-card-max-element">{percent}</h4>}
      </div>
      <Checklist
        items={features.map((f) => <>{f}<br /></>)}
        className="checklist is-pricing-checklist partner-card-checkout-list"
        iconFill="currentColor"
      />
    </div>
  );
}
