import { useEffect, useRef } from "react";
import ProgramCard from "./ProgramCard";
import BecomeButton from "../sub_components/BecomeAffiliateButton";

const TIERS = [
  {
    name: "Star",
    label: "Bi-Weekly Withdrawal",
    figure: "5%",
    features: ["Solo Project Enrollment", "5% Commission", "Discount Code"],
  },
  {
    name: "Champion",
    label: "Weekly Withdrawal",
    figure: "10%",
    features: ["Monthly Project Enrollment", "8% Commission", "10% Discount Code"],
  },
  {
    name: "Legacy",
    label: "24/7 Withdrawal",
    figure: "15%",
    features: ["Yearly Project Enrollment", "10% Commission", "15% Discount Code"],
  },
];

const PARTNER_CARD = {
  name: "Partner",
  figure: "40%",
  label: "Recurring Profit",
  caption: "Become our Taminsight partner and earn up to 40% recurring profit on every client you bring in.",
  cta: { label: "Learn more", to: "/partnership" },
};

/**
 * Plays the cards' entrance animation once, when the row scrolls into view.
 * The hidden start state only applies after `is-armed` is set here, so the cards
 * stay visible without JS and for reduced-motion users.
 */
function useRevealOnce() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      el.classList.add("is-in");
      return undefined;
    }
    el.classList.add("is-armed");
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      el.classList.add("is-in");
      observer.disconnect();
    }, { threshold: 0.2 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}

export default function Program() {
  const cardsRef = useRevealOnce();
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

          <div className="affiliate-partner-cart-container program-cards" ref={cardsRef}>
            {TIERS.map((tier, i) => (
              <ProgramCard
                key={tier.name}
                index={i}
                cta={{ label: `Join as ${tier.name}`, to: "/affiliate_form" }}
                {...tier}
              />
            ))}
            <ProgramCard featured index={TIERS.length} {...PARTNER_CARD} />
          </div>
        </div>
        <div className="affiliate-partner-bottom-button-container">
          <BecomeButton />
        </div>
      </div>
    </div>
  );
}
