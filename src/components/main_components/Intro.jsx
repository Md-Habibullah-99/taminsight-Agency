import { useEffect, useState } from "react";
import { AsteriskIcon } from "../ui/Icons";
import { withBase } from '../../utils/withBase.js';

// Name and portrait shown together; both rotate on the same timer.
const PEOPLE = [
  { name: "Tamim", image: '/images/tamim_profile.jpg' },
  { name: "Shanjida Ferdous", image: '/images/sanjida-ferdous_profile.webp' },
];
// How long the image cross-fade takes (CSS variable --intro-fade-duration).
const FADE_DURATION_MS = 1000;
// How often the name/image changes; keep this longer than the fade.
const CYCLE_INTERVAL_MS = 4000;

export default function Intro() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setIndex((i) => (i + 1) % PEOPLE.length), CYCLE_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  return (
    <section id="quick-intro" className="intro">
      <div className="c-bg-filled into-gradient"></div>
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="quickintro-grid">
            <div className="quickintro-grid__item is-left">
              <div data-scroll-reveal="" className="text-eyebrow is-intro">
                <div className="icon-16"><AsteriskIcon /></div>
                <div className="pl-8 fw2">Meet Insight Builder<br /></div>
              </div>
              <h4>We are the insight of the Taminsight.</h4>
              <div className="quickintro-focus">
                <span className="quickintro-focus-area"><span></span></span>
                <span className="quickintro-focus-area">
                  <svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 24 24" fill="none" className="svgsprite svg-s-32" aria-hidden="true">
                    <path
                      d="M11.8201 4L14.4574 4L20 11.5L14.4574 19H11.8201L14.3956 15.5239C15.467 14.0772 16.2294 13.066 16.6827 12.4902L5 12.4902L5 10.4888L16.6827 10.4888C16.1332 9.78652 15.3709 8.7823 14.3956 7.47612L11.8201 4Z"
                      fill="currentColor"
                    />
                  </svg>
                  <span aria-live="polite">{PEOPLE[index].name}</span>
                </span>
              </div>
            </div>

            <div className="quickintro-grid__item is-right">
              <div className="quickintro-hero" style={{ "--intro-fade-duration": `${FADE_DURATION_MS}ms` }}>
                {/* Rendered in reverse so the first person's image sits on top, as before. */}
                {[...PEOPLE].reverse().map((person) => (
                  <img
                    key={person.name}
                    src={withBase(person.image)}
                    alt={person.name}
                    loading="lazy"
                    className={`quickintro-img${PEOPLE[index].name === person.name ? ' style-show' : ''}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
