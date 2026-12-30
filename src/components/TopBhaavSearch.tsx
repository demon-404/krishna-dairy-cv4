import React, { useState } from 'react';
import { Mic, Search, X } from 'lucide-react';
import type { MasterItem } from '../types';
import { formatRupee, smartMatchMasterItems } from '../utils/gujarati';
import { startGujaratiVoice } from '../utils/voice';
import { triggerHaptic } from '../utils/photo';

interface Props {
  masterItems: MasterItem[];
  onQuickToast: (msg: string) => void;
}

export const TopBhaavSearch: React.FC<Props> = ({ masterItems, onQuickToast }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);

  const matches = query.trim().length > 0 ? smartMatchMasterItems(query, masterItems) : [];

  const handleVoice = () => {
    triggerHaptic(12);
    setListening(true);
    const stop = startGujaratiVoice({
      onInterim: (t) => setQuery(t),
      onFinal: (t) => {
        setQuery(t);
        setOpen(true);
      },
      onError: (msg) => onQuickToast(msg),
      onEnd: () => setListening(false),
    });
    if (!stop) setListening(false);
  };

  return (
    <div className="relative z-30">
      <div className="flex items-center gap-2 rounded-2xl bg-[var(--ios-fill)] px-3 py-2 transition focus-within:ring-2 focus-within:ring-[var(--ios-blue)]/40">
        <Search className="h-4 w-4 shrink-0 text-[var(--ios-label-2)]" />
        <input
          type="search"
          value={query}
          enterKeyHint="search"
          placeholder="ભાવ શોધો... (mag / મગ / khand / તેલ)"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          className="w-full bg-transparent text-[15px] text-[var(--ios-label)] placeholder:text-[var(--ios-label-3)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); setOpen(false); }}
            className="rounded-full p-1 text-[var(--ios-label-2)] hover:bg-black/10"
            aria-label="સાફ કરો"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleVoice}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
            listening
              ? 'bg-[var(--ios-red)] text-white animate-pulse'
              : 'bg-[var(--ios-surface)] text-[var(--ios-blue)] ios-shadow'
          }`}
          aria-label="બોલીને ભાવ શોધો"
        >
          <Mic className="h-4 w-4" />
        </button>
      </div>

      {open && query.trim().length > 0 && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="ios-card ios-shadow absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-y-auto p-1.5">
            {matches.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-[var(--ios-label-2)]">
                &ldquo;{query}&rdquo; માટે કોઈ વસ્તુ ભાવ મળ્યો નથી.
              </p>
            ) : (
              matches.map((it) => {
                const isLow = it.stockQty <= it.lowStockThreshold;
                return (
                  <div
                    key={it.id}
                    className="flex flex-col gap-1.5 rounded-xl px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between odd:bg-[var(--ios-surface-2)]/60"
                  >
                    <div className="flex items-center justify-between gap-2 sm:justify-start">
                      <span className="font-semibold text-[var(--ios-label)]">{it.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isLow
                            ? 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'
                            : 'bg-[var(--ios-fill)] text-[var(--ios-label-2)]'
                        }`}
                      >
                        સ્ટોક: {it.stockQty} {it.baseUnit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                      <span className="rounded-lg bg-[var(--ios-amber-bg)] px-2.5 py-1 text-[var(--ios-amber)]">
                        ખરીદ {formatRupee(it.buyRate)}/{it.baseUnit}
                      </span>
                      <span className="rounded-lg bg-[var(--ios-blue-bg)] px-2.5 py-1 text-[var(--ios-blue)]">
                        વેચાણ {formatRupee(it.sellRate)}/{it.baseUnit}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
