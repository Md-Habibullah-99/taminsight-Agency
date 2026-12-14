import LottiePlayer from "./LottiePlayer";
import Checklist from "../ui/Checklist";

// Layout variants: where the animation sits inside the card.
const VARIANTS = {
  bottom: { cardClass: "", animClass: "benefit-card--bottom" },
  "right-middle": { cardClass: "benefit-card--right-middle", animClass: "", hideFeatures: true },
  "right-float": { cardClass: "", animClass: "benefit-card--right-float" },
  // Text block is wrapped so it stays in one column beside the animation.
  "right-corner": { cardClass: "benefit-card--right-corner", animClass: "", wrapText: true },
};
const DEFAULT_VARIANT = { cardClass: "", animClass: "" };

/**
 * Partnership benefit card.
 * - title, frequency (subtitle), features (strings), imgLink (Lottie JSON URL)
 * - placeImg: "bottom" | "right-middle" | "right-float" | "right-corner"
 */
export default function BenefitCard({ title, frequency, imgLink, placeImg = "bottom", features = [] }) {
  const variant = VARIANTS[placeImg] ?? DEFAULT_VARIANT;

  const text = (
    <>
      <div className="benefit-cart-top-elements">
        <h4 className="benefit-card-max-element">{title}</h4>
        {frequency && <h6>{frequency}</h6>}
      </div>
      {!variant.hideFeatures && (
        <Checklist items={features} className="checklist benefit-card-checkout-list" />
      )}
    </>
  );

  return (
    <div className="benefits-cart-inner-container">
      <div className={`benefit_card benefit-card${variant.cardClass ? ` ${variant.cardClass}` : ""}`}>
        {variant.wrapText ? <div>{text}</div> : text}
        <div className={`benefits_animation-container${variant.animClass ? ` ${variant.animClass}` : ""}`}>
          <LottiePlayer src={imgLink} />
        </div>
      </div>
    </div>
  );
}
