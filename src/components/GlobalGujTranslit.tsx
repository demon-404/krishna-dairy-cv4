import React, { useEffect, useState } from 'react';
import { getEngToGujSuggestions } from '../utils/gujarati';
import { triggerHaptic } from '../utils/photo';

function isPhoneticEligible(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.readOnly || el.disabled) return false;
  if (el.dataset.noGlobalTranslit === 'true') return false;
  const type = (el.type || 'text').toLowerCase();
  if (type !== 'text' && type !== 'search') return false;
  const mode = (el.getAttribute('inputmode') || '').toLowerCase();
  if (mode === 'decimal' || mode === 'numeric' || mode === 'tel') return false;
  return true;
}

function getLastWord(input: HTMLInputElement): { word: string; start: number; end: number } | null {
  const pos = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
  const before = input.value.slice(0, pos);
  const m = before.match(/([a-zA-Z]+)$/);
  if (!m) return null;
  return { word: m[1], start: pos - m[1].length, end: pos };
}

export const GlobalGujTranslit: React.FC = () => {
  const [target, setTarget] = useState<HTMLInputElement | null>(null);
  const [sugs, setSugs] = useState<string[]>([]);
  const [wordInfo, setWordInfo] = useState<{ word: string; start: number; end: number } | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useEffect(() => {
    const updateFor = (el: EventTarget | null) => {
      if (!isPhoneticEligible(el)) {
        setSugs([]);
        return;
      }
      const info = getLastWord(el);
      if (!info || info.word.length < 2) {
        setSugs([]);
        return;
      }
      const list = getEngToGujSuggestions(info.word);
      if (!list.length) {
        setSugs([]);
        return;
      }
      const rect = el.getBoundingClientRect();
      // ALWAYS position ABOVE the input so mobile keyboard never covers suggestions
      const popupHeight = 46;
      const preferredTop = rect.top - popupHeight - 6;
      setTarget(el);
      setWordInfo(info);
      setSugs(list);
      setPos({
        top: preferredTop >= 8 ? preferredTop : Math.max(8, Math.min(window.innerHeight - popupHeight - 8, rect.bottom + 6)),
        left: Math.max(8, Math.min(window.innerWidth - 260, rect.left)),
      });
    };

    const onInput = (e: Event) => updateFor(e.target);
    const onBlur = () => setTimeout(() => setSugs([]), 180);

    document.addEventListener('input', onInput, true);
    document.addEventListener('blur', onBlur, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('blur', onBlur, true);
    };
  }, []);

  if (sugs.length === 0 || !target || !wordInfo) return null;

  const applySuggestion = (guj: string) => {
    triggerHaptic(10);
    const val = target.value;
    const nextVal = val.slice(0, wordInfo.start) + guj + val.slice(wordInfo.end);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(target, nextVal);
    else target.value = nextVal;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.focus();
    setSugs([]);
  };

  return (
    <div
      style={{ top: pos.top, left: pos.left }}
      className="ios-card ios-shadow fixed z-[80] flex flex-wrap gap-1.5 p-1.5"
    >
      {sugs.map((s) => (
        <button
          key={s}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            applySuggestion(s);
          }}
          className="key-press-fx rounded-lg bg-[var(--ios-blue-bg)] px-2.5 py-1 text-xs font-bold text-[var(--ios-blue)] hover:brightness-95"
        >
          {s}
        </button>
      ))}
    </div>
  );
};
