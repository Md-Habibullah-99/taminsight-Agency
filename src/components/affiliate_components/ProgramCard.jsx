import CtaLink from '../ui/CtaLink';
import { CheckIcon } from '../ui/Icons';

/**
 * Affiliate program tier card.
 *
 * - name:     small accent heading ("Star")
 * - figure:   the big number ("5%")
 * - label:    spaced uppercase line under the figure ("Bi-Weekly Withdrawal")
 * - caption:  optional short text under the label
 * - features: optional list of strings, shown as bordered rows
 * - cta:      { label, to } or { label, href }
 * - featured: dark variant
 * - index:    position, used to stagger the entrance animation
 */
export default function ProgramCard({ name, figure, label, caption, features = [], cta, featured = false, index = 0 }) {
  return (
    <article
      className={`program-card${featured ? ' is-featured' : ''}`}
      style={{ '--i': index }}
    >
      <div className="program-card__body">
        <h3 className="program-card__name">{name}</h3>
        <p className="program-card__figure">{figure}</p>
        <p className="program-card__label">{label}</p>
        {caption && <p className="program-card__caption">{caption}</p>}

        {features.length > 0 && (
          <ul role="list" className="program-card__features">
            {features.map((feature) => (
              <li key={feature} className="program-card__feature">
                <span className="program-card__feature-icon icon-16"><CheckIcon fill="currentColor" /></span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        )}

        {cta && (
          <div className="program-card__footer">
            <CtaLink
              to={cta.to}
              href={cta.href}
              variant={featured ? 'white' : 'primary'}
              className="program-card__cta"
              labelClassName=""
            >
              {cta.label}
            </CtaLink>
          </div>
        )}
      </div>
    </article>
  );
}
