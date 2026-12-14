

import CtaLink from "../ui/CtaLink";
import { AsteriskIcon } from "../ui/Icons";
import { withBase } from "../../utils/withBase";
import { PLACEHOLDER_URL } from "../../data/site";

export default function PartnershipBenifits_last() {
  
  const our_partners = [
    {
      name: "Alicia Jarrett",
      title: "Co-Founder, SCO",
      image: "/images/cats/horaizontalCat.jpg",
      video_link: PLACEHOLDER_URL
    }
    ,
    {
      name: "Mina Soliman",
      title: "Founder at Culturize.inc",
      image: "/images/cats/horaizontalCat.jpg",
      video_link: PLACEHOLDER_URL
    }
  ]
  
  return (
    <section className="intro" id="partners">
      <div className="c-bg-filled into-gradient"></div>
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="quickintro-grid">
            <div className="quickintro-grid__item is-left partner-benifits-last">
              <div data-scroll-reveal="" className="text-eyebrow is-intro">
                <div className="icon-16"><AsteriskIcon /></div>
                <div className="pl-8 fw2">BENEFITS<br /></div>
              </div>
              <h4>Our Partners</h4>
              <div className="our-partners-description">
                <p>Ready to join the elite league of partners and kickstart your money-making venture today?</p>
              </div>

              <div className="become-partner--benefits">
                <div className="price_card_footer">
                  <CtaLink to="/partnership_form" variant="white" labelClassName="">Become Our Partner</CtaLink>
                </div>

              </div>


            </div>
            <div className="quickintro-grid__item is-right">
              <div className="our-partners-image_card-container" data-scroll-reveal="">
                {
                  our_partners.map((partner) => (
                    <div className="our-partners-image-card" key={partner.name}>
                      <div className="our-partners-image-container">
                        
                        <div className="overlay-content">
                          <div className="play-icon">
                            <a href={partner.video_link}>
                            <img src={withBase("/images/play.png")} alt={`Play ${partner.name} video`} />
                            </a>
                            </div>
                          <div className="overlay-content-text">
                            <h3>{partner.name}</h3>
                            <p>{partner.title}</p>
                          </div>
                        </div>

                        <img src={withBase(partner.image)} alt={partner.name} />
                      </div>
                    </div>
                  ))
                }
              </div>
            </div>

          </div>
        </div>
      </div>
    </section>
  )
}



