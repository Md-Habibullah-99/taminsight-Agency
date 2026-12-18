import { useEffect, useRef, useState } from 'react';
import { AI_ASSISTANTS, buildAiSummaryPrompt } from '../../data/aiSummary.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { ChatGptIcon, ClaudeIcon, GeminiIcon, GrokIcon, PerplexityIcon } from '../ui/AiIcons';

const ICONS = {
  claude: ClaudeIcon,
  chatgpt: ChatGptIcon,
  perplexity: PerplexityIcon,
  gemini: GeminiIcon,
  grok: GrokIcon,
};

const NOTE_MS = 6000;

/** Footer row: open an AI assistant with a ready-made prompt about Taminsight. */
export default function AiSummaryLinks() {
  const [note, setNote] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const prompt = buildAiSummaryPrompt(`${window.location.origin}/`);
  const encoded = encodeURIComponent(prompt);

  const onCopyMode = (name, prefill, customNote) => {
    // The link itself still opens the assistant; this only puts the prompt on the clipboard.
    copyToClipboard(prompt);
    setNote(customNote || (prefill
      ? `Prompt copied. If ${name} opens empty, paste it in (Ctrl+V / ⌘V).`
      : `Prompt copied. Paste it into ${name} (Ctrl+V / ⌘V).`));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(''), NOTE_MS);
  };

  return (
    <div className="ai-summary">
      <p className="footer-primary-right-title ai-summary__title">Ask AI about us</p>
      <ul className="ai-summary__list" role="list">
        {AI_ASSISTANTS.map(({ id, name, title, prefill, copy, note: customNote, url }) => {
          const Icon = ICONS[id];
          return (
            <li key={id}>
              <a
                className="ai-summary__link"
                href={url(encoded)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={prefill
                  ? `Ask ${name} about Taminsight${copy ? ' (the prompt is also copied)' : ''}`
                  : `Copy a prompt about Taminsight and open ${name}`}
                title={title || name}
                onClick={copy ? () => onCopyMode(name, prefill, customNote) : undefined}
              >
                <span className="ai-summary__icon"><Icon /></span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className={`ai-summary__note${note ? ' is-visible' : ''}`} role="status" aria-live="polite">{note}</p>
    </div>
  );
}
