
import PartnershipHero from "../partnership_components/PartnershipHero";
import PartnershipHowitsWorks from "../partnership_components/PartnershipHowitsWorks";
import PartnershipBenifits from "../partnership_components/PartnershipBenifits";
import ValuedOver from "../partnership_components/ValuedOver";
import SharedResponsibility from "../partnership_components/SharedResponsibility";
import LookingFor from "../partnership_components/LookingFor";
import PartnershipBenifits_last from "../partnership_components/PartnershipBenifits_last";
import PartnershipFAQItem from "../partnership_components/PartnershipFAQs";
import AffiliateSupport from "../affiliate_components/AffiliateSupport";
import BecomePartnerSection from "../sub_components/BecomePartnerSection";


export default function Partnership() {
  return (
    <>
      <PartnershipHero />
      <PartnershipHowitsWorks />
      <PartnershipBenifits />
      <ValuedOver />
      <SharedResponsibility />
      <LookingFor />
      <PartnershipBenifits_last />
      <PartnershipFAQItem />
      <AffiliateSupport />
      <BecomePartnerSection text={"Become Our Partner"} />
    </>
  );
}