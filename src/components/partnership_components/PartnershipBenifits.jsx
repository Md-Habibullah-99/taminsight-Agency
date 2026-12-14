




import BenefitCard from "../sub_components/Benifits_Cards";
import BecomeButton from "../sub_components/BecomeAffiliateButton";



// Placeholder animation shared by every card (hosted on the old Webflow CDN).
const FAST_WORK_ANIMATION = "https://cdn.prod.website-files.com/65111bc3d36d02e461763c5f/655097f7746087a0082c2a85_fast-work.json";

export default function PartnershipBenifits() {
  const cards = [
    {
      title: "Get a Free Custom-Built Website *",
      frequency: "Stay in control and monitor your projects effortlessly with a swanky website for completely FREE",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "right-middle",
      features: [],
    },
    {
      title: "Daily Report",
      frequency: "Stay effortlessly informed with our accessible Daily Report",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "right-float",
      features: [
        "Access to real-time reports",
        "Monitor and track your progress",
      ],
    },
    {
      title: "Dedicated Team",
      frequency: "Elevate your project's success with an exclusive dedicated team, customized JUST FOR YOU!",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "bottom",
      features: [
        "Team solely focused on your project",
        "Skilled project manager",
      ],
    },
    // right side
    {
      title: "Collaborative Growth",
      frequency: "Unleash your business's potential with collaborative growth",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "bottom",
      features: [
        "24/7 team support",
        "Comprehensive marketing strategies",
      ],
    },
    {
      title: "Enrollment for FREE",
      frequency: "Join as our partner and start earning",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "right-corner",
      features: [
        "$0 enrollment fee",
        "Six star service",
        "Speedy turnover",
      ],
    },
    {
      title: "Steady Profit",
      frequency: "Maximize your earnings with effortless recurring profits!",
      imgLink: FAST_WORK_ANIMATION,
      placeImg: "right-corner",
      features: [
        "Earn up to 40% of project earnings",
        "Unlock unlimited growth",
        "Expand the network, soar the revenue",
      ],
    },
  ];

  const leftSideCards = cards.slice(0, Math.ceil(cards.length / 2));
  const rightSideCards = cards.slice(Math.ceil(cards.length / 2));



  return (
    <>
      <div className="affiliate-program affiliate-program_container" id="benefits">
        {/* color gradient */}
        <div className="affiliate_program__bg"></div>
        <div className="global-padding global-padding-section">
          <div className="container-large">
            <div className="section-header">
              <div className="section_header_wrapper">
                <div data-scroll-reveal="" className="text-eyebrow is-process">
                  <div>BENEFITS</div>
                </div>
                <h1 data-scroll-reveal="" className="heading-gradient is-bg-cream"><span className="newline">Our Partnership Benefits{" "}</span>
                <span className="newline">That You’ll Love</span>
                </h1>
              </div>
            </div>

            <div className="benefits-cart-container-container">
              <div className="benefits-cart-container">
                <div className="benefits-card-left_right">
                  {leftSideCards.map((c) => <BenefitCard key={c.title} {...c} />)}
                </div>
                <div className="benefits-card-left_right">
                  {rightSideCards.map((c) => <BenefitCard key={c.title} {...c} />)}
                </div>
              </div>
            </div>

          </div>
          <div className="affiliate-partner-bottom-button-container">
            <BecomeButton to="/partnership_form" label="Become Our Partner"/>
          </div>
        </div>
      </div>
    </>
  )
}