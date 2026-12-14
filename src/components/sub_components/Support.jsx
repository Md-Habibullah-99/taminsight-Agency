import AnimatedCards from "./AnimatedCards";
import options from "../../data/process/supportCardOptions.json";


export default function Support({ id = "support" }) {
  return (
    <section className="services" id={id}>
      <div className="c-bg-filled gradient-process"></div>
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="section-header">
            <div className="section_header_wrapper">
              <h2 data-scroll-reveal="" className="heading-gradient">
                <span className="newline">Support</span>
                </h2>
              <div data-scroll-reveal="" className="text-eyebrow support-small-description">
                <div >A collection of guides to help you succeed as a referral partner</div>
              </div>
            </div>
          </div>
          <div className="section-content">
            <div className="block_main_wrapper">

              <AnimatedCards items={options} />
              
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}