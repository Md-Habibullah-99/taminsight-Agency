import CtaLink from '../ui/CtaLink';
import Checklist from '../ui/Checklist';

/**
 * Affiliate program tier card, built from the design-system pricing card
 * (`.pricing_card.light` / `.pricing_card.dark`) and the shared checklist.
 *
 * - name:     tier name ("Star")
 * - figure:   headline number ("5%")
 * - label:    line under the number ("Bi-Weekly Withdrawal")
 * - caption:  optional short text under the label
 * - features: optional list of strings
 * - cta:      { label, to } or { label, href }
 * - featured: dark variant
 * - index:    position, used to stagger the entrance animation
 */
export default function ProgramCard({ name, figure, label, caption, features = [], cta, featured = false, index = 0 }) {
  return (
    <article
      className={`pricing_card ${featured ? 'dark' : 'light'} program-card${featured ? ' is-featured' : ''}`}
      style={{ '--i': index }}
    >
      <div className="program-card__body">
        <div className="partner-cart-top-elements">
          <h4 className="partner-card-max-element">{name}</h4>
          <h4 className="partner-card-max-element">{figure}</h4>
          <h6>{label}</h6>
        </div>

        {caption && <p className="program-card__caption">{caption}</p>}

        {features.length > 0 && (
          <Checklist
            items={features}
            className="checklist is-pricing-checklist partner-card-checkout-list"
            iconFill="currentColor"
          />
        )}

        {cta && (
          <div className="program-card__footer">
            <CtaLink to={cta.to} href={cta.href} variant={featured ? 'white' : 'primary'}>
              {cta.label}
            </CtaLink>
          </div>
        )}
      </div>
    </article>
  );
}
