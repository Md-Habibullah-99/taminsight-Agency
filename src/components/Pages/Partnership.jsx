
import PartnershipHero from "../partnership_components/PartnershipHero";
import PartnershipHowitsWorks from "../partnership_components/PartnershipHowitsWorks";
import PartnershipBenifits from "../partnership_components/PartnershipBenifits";
import ValuedOver from "../partnership_components/ValuedOver";
import SharedResponsibility from "../partnership_components/SharedResponsibility";
import LookingFor from "../partnership_components/LookingFor";
import PartnershipBenifits_last from "../partnership_components/PartnershipBenifits_last";
import PartnershipFAQItem from "../partnership_components/PartnershipFAQs";
import Support from "../sub_components/Support";
import BecomePartnerSection from "../sub_components/BecomePartnerSection";


export default function Partnership() {
  return (
    <div className="page_wrap">
      <PartnershipHero />
      <PartnershipHowitsWorks />
      <PartnershipBenifits />
      <ValuedOver />
      <SharedResponsibility />
      <LookingFor />
      <PartnershipBenifits_last />
      <PartnershipFAQItem />
      <Support />
      <BecomePartnerSection text={"Become Our Partner"} to={"/partnership_form"}/>
    </div>
  );
}