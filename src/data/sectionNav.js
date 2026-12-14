/**
 * Sections shown in the sticky bottom menu, per route.
 *
 * - The first entry is the round "back to top" icon link (label: null).
 * - `id` must match an element id on that page; the menu scrolls to it.
 * - `also` lists extra section ids that should highlight the same link
 *   while they are in view (sections that have no menu entry of their own).
 * Routes without an entry get no bottom menu.
 */
export const SECTION_NAV = {
  '/': [
    { id: 'home', label: null },
    { id: 'projects', label: 'Work' },
    { id: 'process', label: 'Process' },
    { id: 'plans', label: 'Plans' },
    { id: 'quick-intro', label: 'About' },
    { id: 'faqs', label: 'Faqs' },
  ],
  '/affiliate': [
    { id: 'top', label: null },
    { id: 'overview', label: 'About' },
    { id: 'program', label: 'Program' },
    { id: 'why-join', label: 'Why join' },
    { id: 'faqs', label: 'Faqs' },
    { id: 'support', label: 'Support' },
  ],
  '/partnership': [
    { id: 'top', label: null },
    { id: 'plan', label: 'Plan' },
    { id: 'benefits', label: 'Benefits', also: ['value'] },
    { id: 'roles', label: 'Roles' },
    { id: 'looking-for', label: 'Criteria', also: ['partners'] },
    { id: 'faqs', label: 'Faqs', also: ['support'] },
  ],
};
