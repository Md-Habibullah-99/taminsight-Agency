// "Ask AI about us" links in the footer. Each assistant opens in a new tab with
// a ready-made prompt. The prompt carries the key facts itself, because the site
// is a JavaScript app that many AI browsing tools can't render.
//
// These prompt-in-URL formats are not official APIs and may change; re-test
// the links now and then.

export function buildAiSummaryPrompt(siteUrl) {
  return [
    `I'm looking at Taminsight (${siteUrl}), the brand and communication design studio of Tamim, based in Dhaka, Bangladesh and working since 2018.`,
    'Services: logo & identity design, packaging & label design, flyers, brochures & publications, social media design, press ads and motion visuals.',
    'Ways to work with them: a Monthly Design Partnership ($2,500/month) or fixed-scope custom projects. They also run an affiliate program and a partnership program.',
    'Please give me a short summary of what Taminsight offers, who it is a good fit for, and what I should ask before booking a call.',
  ].join(' ');
}

// prefill: the prompt goes in the link. Only Claude reliably fills it in for
//          the visitor to edit; the others are flaky (ChatGPT has shown only one
//          letter of a `q` prompt), so every other assistant ALSO copies the
//          prompt to the clipboard and the footer tells the visitor to paste it.
// ChatGPT (neither `q` nor `prompt` fills it in) is copy-and-open only.
// Gemini: the Gemini app has no prompt parameter, so the icon opens Google AI Mode
// (Gemini-powered, `udm=50`), which takes the prompt and asks the visitor to confirm
// it once ("Continue with this search?"). `note` overrides the default footer note.
export const AI_ASSISTANTS = [
  { id: 'claude', name: 'Claude', prefill: true, copy: false, url: (q) => `https://claude.ai/new?q=${q}` },
  {
  id: 'chatgpt',
  name: 'ChatGPT',
  prefill: true,
  copy: true,
  url: (q) => `https://chatgpt.com/?prompt=${q}`,
},
  { id: 'perplexity', name: 'Perplexity', prefill: true, copy: true, url: (q) => `https://www.perplexity.ai/search?q=${q}` },
  {
    id: 'gemini',
    name: 'Gemini',
    title: 'Gemini (Google AI Mode)',
    prefill: true,
    copy: true,
    note: 'Google may ask "Continue with this search?": click "Yes, continue". The prompt is also copied.',
    url: (q) => `https://www.google.com/search?udm=50&q=${q}`,
  },
  { id: 'grok', name: 'Grok', prefill: true, copy: true, url: (q) => `https://grok.com/?q=${q}` },
];
