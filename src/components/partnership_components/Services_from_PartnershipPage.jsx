

import Grab_Value from "../sub_components/Grab_Value";
import { PLACEHOLDER_URL } from "../../data/site";

export default function Services({servicesArr = []}) {
  return (
    <div className="services_mini_container">
      <div className="services_line-container-main">
        {servicesArr.map((service) => (
          <div key={service.title} className="benefit-cart-top-elements services_line-container">
            <h5 className="benefit-card-max-element">{service.title}</h5>
            <h5 className="services_line-price">{service.price}</h5>
          </div>
        ))}
        
      </div>
      <div className="partner-services_bottom-value">
        <div className="total-value-wrapper">Total Free Value <span className="price">$3000</span>
          <a href={PLACEHOLDER_URL} className="grab-offer-link">
            <Grab_Value content={["Grab Your", "Offer"]} />
          </a>
        </div>
      </div>
    </div>
  );
}

