import { Link } from "react-router-dom";
import Logo from "../ui/Logo";
import useNavbarMenu from "../../hooks/useNavbarMenu";
import { COMPANY_DECK_URL, CASE_STUDY_URL, CONTACT_EMAIL } from "../../data/site";

const external = { target: "_blank", rel: "noopener noreferrer" };

// Text link with the hover "roll" effect (.btn_link + data-text on the span).
function NavLink({ children, ...props }) {
  const label = typeof children === "string" ? children : undefined;
  const inner = <em><span data-text={label}>{children}</span></em>;
  return props.to
    ? <Link className="btn btn_link w-inline-block" {...props}>{inner}</Link>
    : <a className="btn btn_link w-inline-block" {...external} {...props}>{inner}</a>;
}

export default function Header() {
  const { topRef, menuRef, overlayRef, hamburgerRef } = useNavbarMenu();

  return (
    <header className="navbar">
      <div id="js-navbar-top" className="navbar_top" ref={topRef}>
        <div className="navbar-grid">
          <Link to="/" className="navbar_logo w-inline-block w--current">
            <Logo />
          </Link>
          <div className="menu_list">
            <div className="menu_list_wrapper">
              <NavLink to="/affiliate">Affiliate</NavLink>
              <NavLink href={COMPANY_DECK_URL}>Company Deck</NavLink>
              <NavLink href={CASE_STUDY_URL}>Case Study</NavLink>
            </div>
            <div className="navbar_cta">
              <a href={`mailto:${CONTACT_EMAIL}`} className="btn_cta btn-ripple btn-nav w-inline-block">
                <div className="btn-ripple_effect"><span></span></div>
                <div className="btn-ripple_text text-center"><span data-text="SAY HI">Let&apos;s talk</span></div>
              </a>
            </div>
            <div className="navbar_toggle">
              <button
                type="button"
                id="humburger-btn"
                ref={hamburgerRef}
                className="btn_menu"
                aria-label="Toggle menu"
                aria-controls="js-navbar-menu"
              >
                <span></span><span></span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <nav id="js-navbar-menu" className="navbar_menu" ref={menuRef}>
        <div className="navbar_menu_wrapper">
          <div className="navbar_menu_links">
            <Link to="/" className="btn_link is-only-mobile">Home</Link>
            <Link to="/affiliate" className="btn_link is-only-mobile">Affiliate</Link>
            <Link to="/partnership" className="btn_link is-only-mobile">Partnership</Link>
            <a href={COMPANY_DECK_URL} {...external} className="btn_link is-only-mobile">Company Deck</a>
            <a href={CASE_STUDY_URL} {...external} className="btn_link is-only-mobile">Case Study</a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="btn_link is-only-mobile">Contact</a>
          </div>
        </div>
      </nav>
      <div id="js-menu-overlay" className="menu-overlay" ref={overlayRef}></div>
    </header>
  );
}
