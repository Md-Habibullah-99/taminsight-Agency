import { Outlet, useLocation } from "react-router-dom";
import Header from "../main_components/Header";
import Footer from "../main_components/Footer";
import useCustomCursor from "../../hooks/useCustomCursor";
import useReloadOnBfcacheRestore from "../../hooks/useReloadOnBfcacheRestore";
import BottomMenuSticky from "./BottomMenu_stickey";
import { SECTION_NAV } from "../../data/sectionNav";

export default function Layout() {
  const { dotRef, outlineRef, outerOutlineRef, tooltipRef } = useCustomCursor();
  useReloadOnBfcacheRestore();
  const { pathname } = useLocation();
  // The "click to copy email" band is hidden on affiliate routes.
  const isAffiliatePage = pathname.startsWith('/affiliate');
  const sectionLinks = SECTION_NAV[pathname];

  return (
    <>
      <div className="cursor-dot" data-cursor-dot ref={dotRef}>
        <div
          className="cursor-tooltip"
          ref={tooltipRef}
          style={{ position: 'absolute', left: '20px', top: '-30px', display: 'none' }}
        />
      </div>
      <div className="cursor-outline" data-cursor-outline ref={outlineRef}></div>
      <div className="cursor-another-outline" data-another-cursor-outline ref={outerOutlineRef}></div>
      <Header />
      <main>
        <Outlet />
      </main>
      {/* Re-mount per route so the scroll-spy binds to the new page's sections. */}
      {sectionLinks && <BottomMenuSticky key={pathname} links={sectionLinks} />}
      <Footer showPrimaryUp={!isAffiliatePage} />
    </>
  );
}
