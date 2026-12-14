

import LookingForCard from "../sub_components/LookingForCard"
import BecomeButton from "../sub_components/BecomeAffiliateButton"
import partnerCategories from "../../data/partnerCategories"

const cards = partnerCategories.map(({ value, img, description }) => ({ title: value, img, description }))

export default function LookingFor() {
  return (
    <section className="services" id="looking-for">
      <div className="c-bg-filled gradient-process"></div>
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="section-header">
            <div className="section_header_wrapper">
              <h2 data-scroll-reveal="" className="heading-gradient">
                <span className="newline">What Are We Looking For?</span>
                </h2>
              <div data-scroll-reveal="" className="text-eyebrow support-small-description">
                <div >Learn about essentials to join as our Partner</div>
              </div>
            </div>
          </div>
          <LookingForCard card_arr={cards} />
          <div className="become_something-form-looking-for">
            <BecomeButton to="/partnership_form" label="Become Our Partner" />
          </div>
        </div>
      </div>
    </section>
  )
}


