import React from "react";
import AffiliateHero from "../affiliate_components/AffiliateHero";
import AffiliateModel from "../affiliate_components/Model";
import Program from "../affiliate_components/Program";
import WhyShouldJoin from "../affiliate_components/WhyShouldJoin";
import AffiliateFAQItem from "../affiliate_components/AffiliateFAQ";
import AffiliateSupport from "../affiliate_components/AffiliateSupport";
import BecomePartnerSection from "../sub_components/BecomePartnerSection";


function Affiliate() {
  return (
    <>
      <AffiliateHero />
      <AffiliateModel />
      <Program />
      <WhyShouldJoin />
      <AffiliateFAQItem />
      <AffiliateSupport />
      <BecomePartnerSection text={"Become Our Affiliate Partner"}/>
    </>
  )
}

export default Affiliate;