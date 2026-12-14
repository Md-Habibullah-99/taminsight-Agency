import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "../ui/Icons";
import "../../Styles/components_Style/FAQSection.css";

const PANEL_TRANSITION = 'height 0.4s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.15s ease-in-out';

/** One accordion row. Height is animated from 0 to the panel's measured content height. */
export function FAQItem({ faq = { question: '', answer: '' }, index = 0, isOpen = false, onToggle = () => {} }) {
  const contentRef = useRef(null);
  const [height, setHeight] = useState(0);
  // Content stays visible while collapsing and is hidden once the panel is fully closed.
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const measure = () => {
      const el = contentRef.current;
      if (!el) return;
      if (isOpen) {
        setIsVisible(true);
        // +10px buffer, as before, so descenders are never clipped.
        setHeight(el.scrollHeight + 10);
      } else {
        setHeight(0);
      }
    };
    measure();
    // Re-measure once fonts/images inside the answer have settled.
    const timeoutId = setTimeout(measure, 50);
    return () => clearTimeout(timeoutId);
  }, [isOpen]);

  const toggle = () => onToggle(index);
  const panelId = `faq-panel-${index}`;

  return (
    <div className="faq">
      <div className={`faq_item is-faq-card ${isOpen ? 'is-open' : ''}`}>
        <div
          className="faq_header is-faq-card"
          onClick={toggle}
          role="button"
          tabIndex={0}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggle();
            }
          }}
        >
          <h6 className="faq_headling">{faq?.question ?? ''}</h6>
          <div className={`faq_icon ${isOpen ? 'is-rotated' : ''}`}>
            <ChevronDownIcon />
          </div>
        </div>
        <div
          id={panelId}
          className="faq_content"
          ref={contentRef}
          onTransitionEnd={(e) => {
            if (e.propertyName === 'height' && !isOpen) setIsVisible(false);
          }}
          style={{
            height: `${height}px`,
            opacity: isVisible ? 1 : 0,
            transition: PANEL_TRANSITION,
            overflow: 'hidden',
            display: 'block',
            gridTemplateRows: 'unset',
            willChange: 'height, opacity',
          }}
          aria-hidden={!isOpen}
        >
          <div className="faq_content_body">
            {typeof faq?.answer === 'string' ? <p>{faq.answer}</p> : faq?.answer ?? ''}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A list of FAQItems where at most one is open at a time. */
export function FAQList({ faqs = [] }) {
  const [openIndex, setOpenIndex] = useState(null);
  const toggle = (index) => setOpenIndex((current) => (current === index ? null : index));

  return faqs.map((faq, idx) => (
    <FAQItem key={faq.question || idx} faq={faq} index={idx} isOpen={openIndex === idx} onToggle={toggle} />
  ));
}

/** FAQ section used on the affiliate and partnership pages. */
export default function FAQs({ faqs = [] }) {
  return (
    <section id="faqs" className="faqs affiliate-faqs">
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="faqs-grid">
            <div className="faqs-grid-item is-left affiliate-fqe-left">
              <div className="font-bold">FREQUENTLY ASKED QUESTIONS</div>
              <div className="text-5xl">In Case You Are Wondering…</div>
            </div>
            <div className="faqs-grid-item is-right">
              <FAQList faqs={faqs} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
