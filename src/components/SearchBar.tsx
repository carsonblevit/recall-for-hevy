import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { removeChip, type Query } from '../lib/query';
import { suggestExercises, type SearchIndex } from '../lib/search';
import type { Unit } from '../lib/types';

const PLACEHOLDERS = [
  'Try: bench 225x5',
  'Try: squat last 3 months',
  'Try: "knee"',
  'Try: deadlift heaviest',
  'Try: pr this year',
  'Try: pull up 10+ reps',
];

const QUICK_DATES = [
  ['Last 30 days', 'last 30 days'],
  ['This year', 'this year'],
  ['Last year', 'last year'],
];

export function SearchBar(props: {
  input: string;
  setInput: (s: string) => void;
  query: Query;
  index: SearchIndex;
  unit: Unit;
  onHelp: () => void;
}) {
  const { input, setInput, query, index } = props;
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  // suggestions open only once someone types, not when a search arrives from a link or a tap
  const [typing, setTyping] = useState(false);
  const [ph, setPh] = useState(0);

  useEffect(() => {
    // focus the box on desktop; on phones that would throw the keyboard over the page
    if (window.matchMedia?.('(pointer: fine)').matches) ref.current?.focus({ preventScroll: true });
    const t = setInterval(() => setPh((p) => (p + 1) % PLACEHOLDERS.length), 3500);
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(t);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // suggest exercise names for the words being typed (not for filters)
  const lastWords = useMemo(() => {
    const words = query.words;
    return words.length ? words.join(' ') : '';
  }, [query.words]);
  const suggestions = useMemo(() => {
    if (!lastWords) return [];
    const list = suggestExercises(index, lastWords, 6);
    // hide when the only suggestion is already exactly what's typed
    return list;
  }, [index, lastWords]);
  const showSuggest = focused && typing && suggestions.length > 0 && !query.exercise.length;

  const pickSuggestion = (title: string) => {
    // replace the free words with the exact exercise, keep every filter
    let next = input;
    for (const w of query.words) {
      next = next.replace(new RegExp(`(^|\\s)${escapeRe(w)}(?=\\s|$)`, 'i'), ' ');
    }
    const quoted = `ex:${title.toLowerCase().replace(/\s+/g, '_')}`;
    setInput(`${quoted} ${next.trim()}`.trim() + ' ');
    setActive(-1);
    setTyping(false);
    ref.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (showSuggest) setTyping(false);
      else setInput('');
      return;
    }
    if (!showSuggest) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(suggestions.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pickSuggestion(suggestions[active].title);
    }
  };

  const toggle = (token: string, on: boolean) => {
    if (on) setInput(`${input.trim()} ${token}`.trim());
    else setInput(input.replace(new RegExp(`(^|\\s)${escapeRe(token)}(?=\\s|$)`, 'i'), ' ').replace(/\s{2,}/g, ' ').trim());
  };

  const hasDate = query.chips.some((c) => c.key === 'date');
  const chips = query.chips;

  return (
    <div class="search">
      <div class={`search-box ${focused ? 'focused' : ''}`}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M15.5 15.5 L20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        <input
          ref={ref}
          value={input}
          onInput={(e) => {
            setInput((e.target as HTMLInputElement).value);
            setActive(-1);
            setTyping(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => {
            setFocused(false);
            setTyping(false);
          }, 150)}
          onKeyDown={onKeyDown}
          placeholder={PLACEHOLDERS[ph]}
          spellcheck={false}
          autocomplete="off"
          aria-label="Search your workout history"
        />
        {input ? (
          <button class="clear" onClick={() => { setInput(''); ref.current?.focus(); }} aria-label="Clear">×</button>
        ) : (
          <kbd>/</kbd>
        )}
        {showSuggest && (
          <ul class="suggest" role="listbox">
            {suggestions.map((s, i) => (
              <li
                role="option"
                aria-selected={i === active}
                class={i === active ? 'active' : ''}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickSuggestion(s.title);
                }}
              >
                <span>{s.title}</span>
                <small>{s.sets} sets</small>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div class="filters">
        {chips.map((c) => (
          <span class="chip">
            {c.label}
            {c.key !== 'words' && (
              <button onClick={() => setInput(removeChip(input, c))} aria-label={`Remove ${c.label}`}>×</button>
            )}
          </span>
        ))}
        {!hasDate &&
          QUICK_DATES.map(([label, token]) => (
            <button class="chip ghost" onClick={() => toggle(token, true)}>+ {label}</button>
          ))}
        {!query.prOnly && <button class="chip ghost" onClick={() => toggle('pr', true)}>+ Records only</button>}
        <button class="chip ghost help" onClick={props.onHelp}>How to search</button>
      </div>
    </div>
  );
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
