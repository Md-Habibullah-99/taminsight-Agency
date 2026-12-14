# Refactor notes

The visual design is unchanged: desktop pages were screenshot-compared pixel by pixel
before/after, and the only differences are the text fixes listed below.

## Copied-in library code removed / fixed
- `Styles/main.css` contained a full copy of **normalize.css + webflow.css** (~2,170 lines,
  incl. a base64 icon font). Moved to `Styles/base/webflow-base.css` and pruned to the
  normalize rules + the 5 Webflow classes still used (290 unused rules removed).
- 157 references to Webflow "deleted" variables (`--space--s-8\<deleted|variable-…\>`)
  mapped to the real design tokens (`--space--8`, `--radius--24`, …). Missing tokens added
  to `:root` (`--space--56`, `--font--text-xs`, `--color--cod-gray`, …). Typo token
  `--color--brand-orang` removed.
- Tailwind was `@import`ed 4 times (3 page CSS files re-imported it). Now once, in `tail.css`.
- `index.html`: removed Webflow's jQuery (CDN), the Webflow touch-detection script and the
  WebFont loader (now a plain Google Fonts link).
- `src/index.css` was the Vite starter stylesheet: it turned the page dark (#242424) for
  users with a dark OS theme. Replaced with a token-based base.
- npm: removed unused `jquery`, `hash-router`, `router`, `lottie` (0.0.1 placeholder),
  `@formspree/react`. The bottom menu no longer uses jQuery.
- `lottie-web` (~400 kB) is now lazy-loaded; gsap/swiper/react are split into their own
  chunks. Main JS chunk: 1,487 kB -> ~142 kB.

## Code structure
- `useAppBootstrap` (340 lines of global DOM querying) split into focused hooks:
  `useNavbarMenu`, `useCustomCursor`, `useClockWeather`, `useReloadOnBfcacheRestore`.
  Copy-email is now a React handler in `FooterPrimaryUp`.
- Shared UI in `components/ui/`: `Logo`, `Icons`, `CtaLink`, `Checklist`
  (replaces dozens of copy-pasted SVGs/buttons).
- One FAQ accordion (`sub_components/FAQs.jsx`) instead of two copies; FAQ text moved to
  `data/faqs/`.
- Content moved to `data/`: `site.js` (links, email, address), `clients.js`, `projects.js`,
  `partnerCategories.js`.
- Projects, Benefit cards, Plans tabs, Intro, Footer and Header rewritten as data-driven
  React (no `document.querySelector`, no `dangerouslySetInnerHTML`).
- Weather API key and Formspree id read from env (`.env.example`; key is in `.env.local`).
- ESLint passes with 0 errors/warnings (was 8 errors). Added `npm run check:build`
  (used by the husky pre-push hook but missing).

## Bugs fixed
- Mobile: affiliate (446px) and partnership (1217px) pages were wider than the phone;
  form pages were 557px (inputs had `min-width: 724px`). All pages now fit 390px.
  Partnership hero title, "$3000" badge, responsibilities columns and "looking for"
  cards got mobile layouts; "Let's talk" no longer wraps.
- Partnership form accepted submissions with no category selected.
- Broken images: `/public/images/play.png` (play icons), `logo-design-05-1080.jpg`
  (doesn't exist), and relative `images/...` paths that broke with `VITE_BASE`.
- Duplicate DOM ids (`delete-vars-btn` ×N, `program`, `process`, `how-it-works`,
  logo `clip0_133_30`), nested `<a>` inside `<Link>` in the header, `class=`/`fill-rule=`
  in JSX, missing spaces between heading lines on mobile.
- Unknown routes now redirect home; hamburger is a real `<button>` with `aria-expanded`;
  FAQ has `aria-expanded`; form uses inline errors instead of `alert()`.
- Text: "Responsibilitys", "Coustomer", "Devoloped", "Interpersonnel",
  "FREQUENTLY ASK QUESTION", and leftover "Reestify" -> "Taminsight".

## Still to do (needs your input)
- Fonts, testimonial photos, the "long arrow" in Process and all Lottie animations load
  from Webflow's CDN (`cdn.prod.website-files.com`). Download them into `public/` before
  that Webflow project is removed.
- Placeholder links (`guthib.com`, `#` Terms/Privacy, WhatsApp root URL) are collected in
  `src/data/site.js`.
- Cat photos and partner names on the partnership page look like placeholders.
