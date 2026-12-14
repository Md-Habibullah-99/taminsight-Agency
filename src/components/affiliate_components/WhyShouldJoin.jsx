import { withBase } from "../../utils/withBase";
import Checklist from "../ui/Checklist";

import BecomeButton from "../sub_components/BecomeAffiliateButton";

const BENEFITS = [
  "Highest Affiliate Commission",
  "Easy & Fast Withdrawals",
  "Real-Time Tracking",
  "Dedicated Affiliate Support",
];

export default function WhyShouldJoin() {
  return (
    <div className="hero_header whyshouldjoin_header global-padding-section-left-right" id="why-join">
      <div className="flex flex-col place-content-end ">
        <div className="affiliate-image-outer-container">
          {/* Make image fluid on small screens; cap width on medium+ */}
          <img 
            src={withBase('/images/cats/TheWahCat.jpg')} 
            alt="Affiliate program"
            className="rounded-4xl w-full md:w-96 max-w-full"
          />
        </div>
      </div>
      <div className="hero_header_title-container whyshouldjoin_title-container">
        <h1 className="work_areas whyshouldjoin_heading">
          <div className="headlng-gradient">Why Should You Join the Affiliate Program?</div>
        </h1>
        <div className="flex flex-col gap-5">
          <div className="whyshouldjoin_title-mini">
            Our affiliate program offers an incredible opportunity to turn your influence into income. As a member of our program, you’ll gain access to a wide range of services, allowing you to promote what resonates best with your audience.
          </div>
          <div>
            <Checklist
              items={BENEFITS}
              className="checklist is-pricing-checklist partner-card-checkout-list"
              itemClassName="font-bold"
            />
          </div>
        </div>
        <BecomeButton />
      </div>
    </div>
  )
}