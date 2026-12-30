import React, { useMemo, useState } from 'react';
import { FileEdit, Play, Search, Trash2 } from 'lucide-react';
import { db } from '../db';
import type { DraftBill } from '../types';
import { formatGujDate, formatRupee, round2 } from '../utils/gujarati';
import { triggerHaptic } from '../utils/photo';

interface Props {
  drafts: DraftBill[];
  onResume: (draft: DraftBill) => void;
  onToast: (msg: string) => void;
}

export const DraftsTab: React.FC<Props> = ({ drafts, onResume, onToast }) => {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'amount'>('newest');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = drafts.filter((d) => {
      if (!q) return true;
      const inHeader =
        d.dealerName.toLowerCase().includes(q) ||
        (d.billNumber || '').toLowerCase().includes(q) ||
        d.date.includes(q) ||
        (d.remarks || '').toLowerCase().includes(q);
      const inItems = d.items.some((it) => it.name.toLowerCase().includes(q));
      return inHeader || inItems;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return a.savedAt.localeCompare(b.savedAt);
      if (sortBy === 'amount') {
        const aBuy = a.items.reduce((s, it) => s + (it.buyTotal || 0), 0);
        const bBuy = b.items.reduce((s, it) => s + (it.buyTotal || 0), 0);
        return bBuy - aBuy;
      }
      return b.savedAt.localeCompare(a.savedAt);
    });
  }, [drafts, search, sortBy]);

  return (
    <section className="space-y-3">
      <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--ios-label)] sm:text-base">
            <FileEdit className="h-4 w-4 text-[var(--ios-amber)]" />
            અધૂરા બિલ (Drafts)
          </h2>
          <p className="text-[11px] text-[var(--ios-label-2)]">
            અહીં ફક્ત અધૂરા બિલ જ સેવ થાય છે • પૂરું સેવ થતાં જ અહીંથી હટી જશે
          </p>
        </div>
        {drafts.length > 0 && (
          <button
            type="button"
            onClick={async () => {
              if (!confirm('બધા ડ્રાફ્ટ કાયમ માટે કાઢી નાખવા છે?')) return;
              await db.drafts.clear();
              triggerHaptic(16);
              onToast('બધા ડ્રાફ્ટ સાફ કર્યા');
            }}
            className="rounded-full bg-[var(--ios-red-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-red)]"
          >
            બધા હટાવો
          </button>
        )}
      </div>

      {/* Search + Sort */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2">
          <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ડ્રાફ્ટ શોધો (વેપારી / બિલ નં / વસ્તુ)..."
            className="w-full bg-transparent text-sm focus:outline-none"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="text-xs text-[var(--ios-label-2)]">✕</button>
          )}
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'amount')}
          className="rounded-xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-xs font-semibold"
        >
          <option value="newest">નવું પહેલાં</option>
          <option value="oldest">જૂનું પહેલાં</option>
          <option value="amount">સૌથી વધુ ₹</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="ios-card px-4 py-10 text-center text-sm text-[var(--ios-label-2)]">
          {drafts.length === 0
            ? 'કોઈ અધૂરું બિલ (Draft) નથી.'
            : `"${search}" માટે કોઈ ડ્રાફ્ટ મળ્યો નથી.`}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {filtered.map((d) => {
            const totalBuy = round2(d.items.reduce((s, it) => s + (it.buyTotal || 0), 0));
            const totalSell = round2(d.items.reduce((s, it) => s + (it.sellTotal || 0), 0));
            return (
              <div key={d.id} className="ios-card space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-bold text-[var(--ios-label)]">
                        {d.dealerName || 'નામ બાકી'}
                      </span>
                      {d.billNumber && (
                        <span className="rounded-md bg-[var(--ios-fill)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ios-label-2)]">
                          #{d.billNumber}
                        </span>
                      )}
                      <span className="rounded-md bg-[var(--ios-amber-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ios-amber)]">
                        અધૂરું
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ios-label-2)]">
                      {formatGujDate(d.date)} • {d.items.length} વસ્તુ • સેવ: {new Date(d.savedAt).toLocaleTimeString('en-IN')}
                    </p>
                  </div>
                </div>

                {d.items.length > 0 && (
                  <p className="line-clamp-2 text-xs text-[var(--ios-label-2)]">
                    {d.items.map((it) => `${it.name || 'વસ્તુ'}${it.qtyText ? ` (${it.qtyText})` : ''}`).join(', ')}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 text-xs font-bold tabular-nums">
                  <div className="flex gap-1.5">
                    <span className="rounded-lg bg-[var(--ios-amber-bg)] px-2 py-0.5 text-[var(--ios-amber)]">
                      ખ {formatRupee(totalBuy)}
                    </span>
                    <span className="rounded-lg bg-[var(--ios-blue-bg)] px-2 py-0.5 text-[var(--ios-blue)]">
                      વ {formatRupee(totalSell)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => { triggerHaptic(14); onResume(d); }}
                      className="key-press-fx inline-flex items-center gap-1 rounded-full bg-[var(--ios-blue)] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Play className="h-3 w-3" /> ખોલો
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm('આ ડ્રાફ્ટ કાઢી નાખવો છે?')) return;
                        await db.drafts.delete(d.id);
                        triggerHaptic(12);
                        onToast('ડ્રાફ્ટ હટાવ્યો');
                      }}
                      className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]"
                      aria-label="ડ્રાફ્ટ હટાવો"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
