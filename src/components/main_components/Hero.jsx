import CtaLink from "../ui/CtaLink";
import clients from "../../data/clients";
import { withBase } from "../../utils/withBase";
import { BOOK_A_CALL_URL } from "../../data/site";

const QUOTE_WORDS = ["My", "Favorite", "Quote -", "\"Think,", "Think", "Practice", "Thinking\""];
const HERO_WIDTHS = [500, 800, 1080, 1600];
const heroImg = (w) => withBase(`/images/hero/tamim_hero_${w}.jpg`);

export default function Hero() {
  return (
    <section id="home" className="section_hero">
      <div className="hero_header is-home">
        <div data-scroll-reveal="" className="text-eyebrow is-home">
          <div className="wave">
            <div aria-hidden="true">👋</div>
          </div>
          <div>It&apos;s Tamim, Your brand and communication designer!</div>
        </div>
        <div data-scroll-reveal="" className="hero_content is-home">
          <h1 className="hero_heading headling-display heading-gradient">
            {QUOTE_WORDS.map((word) => <div key={word} className="word">{word}</div>)}
          </h1>
          <div data-scroll-reveal="" className="hero_subtitle">
            <p>Since 2018, I&apos;ve helped 50+ founders transform their brands across SaaS, AI, dating, healthcare,
              e-commerce, fashion and more through designs that create meaningful connections.<br /></p>
          </div>
          <div data-scroll-reveal="" className="hero_cta is-home">
            <CtaLink href="#/#plans" external={false}>See more</CtaLink>
            <CtaLink href={BOOK_A_CALL_URL} variant="border">Book a Call</CtaLink>
          </div>
        </div>
      </div>

      <div className="showreel">
        <div data-scroll-reveal="" className="showreel_container">
          <div className="showreel_container__inner">
            <div className="slider no-select w-slider">
              <div className="mask w-slider-mask">
                <div className="slide w-slide">
                  <img
                    src={heroImg(1600)}
                    srcSet={HERO_WIDTHS.map((w) => `${heroImg(w)} ${w}w`).join(', ')}
                    sizes="100vw"
                    loading="eager"
                    alt="Tamim with the Taminsight team"
                    className="showreel-img"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="worked-with-container">
        <div className="work-with logo-cursor-area" data-logo-cursor-area>
          <div className="clients_logo_title">
            <h2 className="line-height-md c-text-tertiary clients_logo_heading">Brands I&apos;ve Worked With</h2>
          </div>
          <div className="logo-grid">
            {clients.map(({ src, alt, className, containerClassName }) => (
              <div key={src} className={`company-img-container${containerClassName ? ` ${containerClassName}` : ''}`}>
                <img src={withBase(`/images/companyLogo/${src}`)} alt={alt} className={className} loading="lazy" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
