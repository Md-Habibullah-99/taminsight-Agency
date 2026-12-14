import AnimatedCards from "../sub_components/AnimatedCards";
import howAffiliateWorks from "../../data/affiliate/howAffiliateWorks.json"

export default function AffiliateModel() {
  return (
    <>
      <div className="hero_header is-home affiliate-model" id="overview">
        {/* Background gradient for affiliate model */}
        <div className="affiliate-model__bg"></div>

        <div data-scroll-reveal="" className="hero_subtitle">
          <p>Affiliate Model<br /></p>
        </div>
        <div data-scroll-reveal="" className="hero_content is-home">
          <h1 className="hero_heading headling-display heading-gradient is-bg-cream affiliate-title">
            <div className="word">How</div>
            <div className="word">Taminsight</div>
            <div className="word">Affiliate</div>
            <div className="word">Program</div>
            <div className="word">Works</div>
          </h1>

          <div className="global-padding">
            <div className="container-large">
              <AnimatedCards items={howAffiliateWorks} />
            </div>
          </div>
        </div>
      </div>
    </>
  )
}