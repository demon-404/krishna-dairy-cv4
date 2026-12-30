import React, { useMemo, useState } from 'react';
import { MessageCircle, Search } from 'lucide-react';
import type { Bill } from '../types';
import { calcMarginPct, formatRupee, round2 } from '../utils/gujarati';

interface Props {
  bills: Bill[];
}

export const MonthlyReportTab: React.FC<Props> = ({ bills }) => {
  const [mode, setMode] = useState<'items' | 'dealers'>('items');
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [payFilter, setPayFilter] = useState<'all' | 'Cash' | 'UPI' | 'Udhar'>('all');

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (month && !b.date.startsWith(month)) return false;
      if (payFilter !== 'all' && b.paymentMode !== payFilter) return false;
      return true;
    });
  }, [bills, month, payFilter]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (mode === 'items') {
      const map = new Map<string, { name: string; qty: number; buy: number; sell: number; bills: number }>();
      for (const b of filteredBills) {
        for (const it of b.items) {
          const k = it.name.trim().toLowerCase();
          if (!map.has(k)) map.set(k, { name: it.name, qty: 0, buy: 0, sell: 0, bills: 0 });
          const r = map.get(k)!;
          r.qty = round2(r.qty + (it.qty || 0));
          r.buy = round2(r.buy + (it.buyTotal || 0));
          r.sell = round2(r.sell + (it.sellTotal || 0));
          r.bills += 1;
        }
      }
      return Array.from(map.values())
        .filter((r) => !q || r.name.toLowerCase().includes(q))
        .sort((a, b) => b.buy - a.buy);
    }

    const map = new Map<string, { name: string; qty: number; buy: number; sell: number; bills: number }>();
    for (const b of filteredBills) {
      const k = b.dealerName.trim().toLowerCase();
      if (!map.has(k)) map.set(k, { name: b.dealerName, qty: 0, buy: 0, sell: 0, bills: 0 });
      const r = map.get(k)!;
      r.qty += b.items.length;
      r.buy = round2(r.buy + (b.totalBuying || 0));
      r.sell = round2(r.sell + (b.totalSelling || 0));
      r.bills += 1;
    }
    return Array.from(map.values())
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => b.buy - a.buy);
  }, [filteredBills, mode, search]);

  const totalBuy = round2(rows.reduce((s, r) => s + r.buy, 0));
  const totalSell = round2(rows.reduce((s, r) => s + r.sell, 0));
  const totalPct = calcMarginPct(totalBuy, totalSell);

  const shareWhatsApp = () => {
    const lines = rows.slice(0, 10).map((r, i) => `${i + 1}. ${r.name}: ${formatRupee(r.buy)}`);
    const txt = `શ્રી ક્રિષ્ના ડેરી - માસિક હિસાબ (${month || 'બધો સમય'})\nકુલ ખરીદી: ${formatRupee(totalBuy)}\nકુલ વેચાણ: ${formatRupee(totalSell)}\nનફો %: ${totalPct}%\n\n${lines.join('\n')}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
  };

  return (
    <section className="space-y-3">
      <div className="ios-card space-y-2.5 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-2 rounded-xl bg-[var(--ios-fill)] p-1">
            <button
              type="button"
              onClick={() => setMode('items')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mode === 'items' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
            >
              વસ્તુ મુજબ
            </button>
            <button
              type="button"
              onClick={() => setMode('dealers')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mode === 'dealers' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
            >
              વેપારી મુજબ
            </button>
          </div>
          <button
            type="button"
            onClick={shareWhatsApp}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--ios-green-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-green)]"
          >
            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-xl bg-[var(--ios-fill)] px-3 py-1.5">
            <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="શોધો..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl bg-[var(--ios-fill)] px-3 py-1.5 text-sm"
          />
          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value as 'all' | 'Cash' | 'UPI' | 'Udhar')}
            className="rounded-xl bg-[var(--ios-fill)] px-3 py-1.5 text-sm"
          >
            <option value="all">બધા પેમેન્ટ</option>
            <option value="Cash">રોકડ</option>
            <option value="UPI">UPI</option>
            <option value="Udhar">ઉધાર</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="ios-card p-3">
          <p className="text-[11px] text-[var(--ios-label-2)]">કુલ ખરીદી</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-lg font-bold tabular-nums text-[var(--ios-amber)]">{formatRupee(totalBuy)}</p>
            {totalBuy > 0 && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${totalPct >= 0 ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]' : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'}`}>
                {totalPct >= 0 ? '+' : ''}{totalPct}%
              </span>
            )}
          </div>
        </div>
        <div className="ios-card p-3">
          <p className="text-[11px] text-[var(--ios-label-2)]">કુલ વેચાણ</p>
          <p className="text-lg font-bold tabular-nums text-[var(--ios-blue)]">{formatRupee(totalSell)}</p>
        </div>
      </div>

      {rows.length > 0 && (() => {
        const top5 = rows.slice(0, 5);
        const maxVal = Math.max(1, ...top5.map((x) => Math.max(x.sell, x.buy)));
        return (
          <div className="ios-card space-y-2 p-3">
            <h4 className="text-xs font-bold text-[var(--ios-label-2)]">
              ટોપ {top5.length} {mode === 'items' ? 'વસ્તુઓ' : 'વેપારી'}
            </h4>
            <div className="space-y-2">
              {top5.map((r) => {
                const val = Math.max(r.sell, r.buy);
                const pct = Math.max(6, Math.round((val / maxVal) * 100));
                return (
                  <div key={r.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="truncate text-[var(--ios-label)]">{r.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--ios-blue)]">{formatRupee(val)}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ios-fill)]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--ios-blue)] to-[#34c759] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <div className="ios-card divide-y divide-[var(--ios-separator)]">
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--ios-label-2)]">આ મહિનામાં કોઈ ડેટા નથી.</p>
        ) : (
          rows.map((r, i) => (
            <div key={r.name} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
              <div>
                <p className="font-semibold">{i + 1}. {r.name}</p>
                <p className="text-xs text-[var(--ios-label-2)] tabular-nums">
                  {r.bills} એન્ટ્રી • જથ્થો {r.qty}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-bold text-[var(--ios-amber)]">{formatRupee(r.buy)}</p>
                <p className="text-[11px] text-[var(--ios-blue)]">વ {formatRupee(r.sell)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
