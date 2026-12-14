import { FAQList } from "../sub_components/FAQs";
import CtaLink from "../ui/CtaLink";
import homeFaqs from "../../data/faqs/home";
import { withBase } from "../../utils/withBase";
import { CONTACT_EMAIL, BOOK_A_CALL_URL } from "../../data/site";

export default function FAQs() {
  return (
    <section id="faqs" className="faqs main-faqs">
      <div className="global-padding global-padding-section">
        <div className="container-large">
          <div className="section-header is-section-align-left">
            <h2 data-scroll-reveal="" className="heading-gradient mb-md">Frequently<br />asked questions</h2>
            <p data-scroll-reveal="" className="weight-medium">Still have questions? <a href={`mailto:${CONTACT_EMAIL}`}
              className="txt-decoration c-text-primary">Drop us a line - {CONTACT_EMAIL}</a></p>
          </div>
          <div className="faqs-grid">
            <div className="faqs-grid-item is-left">
              <div className="faq-bookcall">
                <div className="faq-bookcall-avatar">
                  <img src={withBase('/images/tamim_profile_mini.png')} loading="lazy" alt="Tamim" className="image-2" />
                </div>
                <div className="div-block-2">
                  <h4>Short on time?</h4>
                  <div className="text-lg">Let&apos;s get started with a brief intro call.</div>
                  <div className="faq-bookcall-img w-embed">
                    <svg xmlns="http://www.w3.org/2000/svg" width="911" height="493" fill="none" aria-hidden="true">
                      <path stroke="#967F4B" strokeWidth="24"
                        d="M901.787 342.359c-86.822-97.132-308.958-257.93-502.935-124.07-242.471 167.325 51.619 391.515 159.061 169.286C665.355 165.345 318.199-192.061 9.647 161.929"
                        opacity=".1" />
                    </svg>
                  </div>
                </div>
                <CtaLink href={BOOK_A_CALL_URL}>Book a Call</CtaLink>
              </div>
            </div>
            <div className="faqs-grid-item is-right">
              <FAQList faqs={homeFaqs} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
