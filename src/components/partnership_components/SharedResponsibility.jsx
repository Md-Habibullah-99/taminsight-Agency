

import BecomeButton from "../sub_components/BecomeAffiliateButton"
import Responsibilities_Cards from "../sub_components/Responsibilities_Cards";


// Placeholder animation shared by every card (hosted on the old Webflow CDN).
const FAST_WORK_ANIMATION = "https://cdn.prod.website-files.com/65111bc3d36d02e461763c5f/655097f7746087a0082c2a85_fast-work.json";

export default function SharedResponsibility() {
  const T_responsibility = [
    {
      title: "Project Management",
      description: "Efficiently manage all aspects of the partnership program",
      imgSrc: FAST_WORK_ANIMATION,
    }
    ,
    {
      title: "Quality Assurance",
      description: "Ensure high-quality services and products for partners and clients",
      imgSrc: FAST_WORK_ANIMATION,
    }
    ,
    {
      title: "Team Collaboration",
      description: "Foster a collaborative environment for seamless teamwork",
      imgSrc: FAST_WORK_ANIMATION,
    }
    ,
    {
      title: "Customer Support",
      description: "Provide responsive and helpful support to partners and clients",
      imgSrc: FAST_WORK_ANIMATION,
    }
  ]
  const P_responsibility = [
    {
      title: "Client Acquisition",
      description: "Focus on attracting clients to the partnership program",
      imgSrc: FAST_WORK_ANIMATION,
    }
    ,
    {
      title: "Sales Pitch",
      description: "Utilize social media and interpersonal skills to convince potential clients",
      imgSrc: FAST_WORK_ANIMATION,
    }
    ,
    {
      title: "Promotional Activities",
      description: "Engage in promotional efforts to boost program awareness",
      imgSrc: FAST_WORK_ANIMATION,
    }
  ]
  
  return (
    <div className="shared_reasponsibility-main-container" id="roles">
      <div className="shared_reasponsibility-sub-container">
        <div className="reasponsibility_content-container">
          <h2>Shared Responsibility, Collaborative Growth</h2>
          <div>
            <h6>Kickstart your entrepreneurial </h6>
            <h6>journey with Taminsight today! </h6>
          </div>
          <div>
            <BecomeButton to="/partnership_form" label="Become Our Partner" />
          </div>
        </div>
        <div className="reasponsibility_content-container">
          <h5>Taminsight's Responsibilities</h5>
          <div className="responsibility_content-body">
            <Responsibilities_Cards content_arr={T_responsibility} />
          </div>
        </div>
        <div className="reasponsibility_content-container">
          <h5>Partner's Responsibilities</h5>
          <div className="responsibility_content-body">
            <Responsibilities_Cards content_arr={P_responsibility} />
          </div>
        </div>
      </div>
    </div>
  )
}

