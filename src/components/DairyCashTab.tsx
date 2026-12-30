import React, { useMemo, useState } from 'react';
import { Home, Plus, Store, Trash2, User } from 'lucide-react';
import { db, todayISO } from '../db';
import type { DudhEntry, GharPerson, KharchCategory, KharchEntry, VakarEntry } from '../types';
import { formatGujDate, formatRupee, parseStrictNumber, round2, sanitizeDecimal } from '../utils/gujarati';
import { triggerErrorHaptic, triggerHaptic } from '../utils/photo';

interface Props {
  dudhEntries: DudhEntry[];
  vakarEntries: VakarEntry[];
  kharchEntries: KharchEntry[];
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

type KharchFilter = 'all' | 'dukan' | 'ghar' | 'રાજનીશ' | 'ચંદ્રેશ';

export const DairyCashTab: React.FC<Props> = ({
  dudhEntries,
  vakarEntries,
  kharchEntries,
  onToast,
  onError,
}) => {
  const [sub, setSub] = useState<'dudh' | 'vakar' | 'kharch'>('dudh');

  // Milk state
  const [dDate, setDDate] = useState(todayISO());
  const [dShift, setDShift] = useState<'સવાર' | 'સાંજ'>('સવાર');
  const [dItem, setDItem] = useState('દૂધ - આખું');
  const [dLiters, setDLiters] = useState('');
  const [dRate, setDRate] = useState('64');

  // Vakar state
  const [vDate, setVDate] = useState(todayISO());
  const [vType, setVType] = useState<'in' | 'out'>('in');
  const [vMode, setVMode] = useState<'Cash' | 'UPI'>('Cash');
  const [vLabel, setVLabel] = useState('');
  const [vAmt, setVAmt] = useState('');

  // Expense state (with દુકાન / ઘર -> રાજનીશ / ચંદ્રેશ)
  const [kDate, setKDate] = useState(todayISO());
  const [kCategory, setKCategory] = useState<KharchCategory>('dukan');
  const [kPerson, setKPerson] = useState<GharPerson>('રાજનીશ');
  const [kLabel, setKLabel] = useState('');
  const [kAmt, setKAmt] = useState('');
  const [kFilter, setKFilter] = useState<KharchFilter>('all');

  const dudhSummary = useMemo(() => ({
    liters: round2(dudhEntries.reduce((s, e) => s + e.liters, 0)),
    amount: round2(dudhEntries.reduce((s, e) => s + e.amount, 0)),
  }), [dudhEntries]);

  const vakarSummary = useMemo(() => {
    const totalIn = round2(vakarEntries.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount, 0));
    const totalOut = round2(vakarEntries.filter((e) => e.type === 'out').reduce((s, e) => s + e.amount, 0));
    return { totalIn, totalOut, net: round2(totalIn - totalOut) };
  }, [vakarEntries]);

  const kharchSummary = useMemo(() => {
    let total = 0;
    let dukan = 0;
    let ghar = 0;
    let rajnish = 0;
    let chandresh = 0;
    for (const e of kharchEntries) {
      total += e.amount;
      if (e.category === 'ghar') {
        ghar += e.amount;
        if (e.person === 'રાજનીશ') rajnish += e.amount;
        else if (e.person === 'ચંદ્રેશ') chandresh += e.amount;
      } else {
        dukan += e.amount;
      }
    }
    return {
      total: round2(total),
      dukan: round2(dukan),
      ghar: round2(ghar),
      rajnish: round2(rajnish),
      chandresh: round2(chandresh),
    };
  }, [kharchEntries]);

  const filteredKharch = useMemo(() => {
    return kharchEntries.filter((e) => {
      if (kFilter === 'all') return true;
      if (kFilter === 'dukan') return e.category !== 'ghar';
      if (kFilter === 'ghar') return e.category === 'ghar';
      return e.category === 'ghar' && e.person === kFilter;
    });
  }, [kharchEntries, kFilter]);

  const addDudh = async (e: React.FormEvent) => {
    e.preventDefault();
    const l = parseStrictNumber(dLiters) ?? 0;
    const r = parseStrictNumber(dRate) ?? 0;
    if (l <= 0) {
      triggerErrorHaptic();
      onError('દૂધનું લિટર 0 કરતાં વધુ નાખો!');
      return;
    }
    await db.dudhEntries.add({
      id: `dudh_${Date.now()}`,
      date: dDate,
      shift: dShift,
      item: dItem.trim() || 'દૂધ',
      liters: round2(l),
      rate: round2(r),
      amount: round2(l * r),
    });
    setDLiters('');
    triggerHaptic(16);
    onToast('દૂધ એન્ટ્રી સેવ થઈ!');
  };

  const addVakar = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = parseStrictNumber(vAmt) ?? 0;
    if (a <= 0) {
      triggerErrorHaptic();
      onError('રકમ 0 કરતાં વધુ નાખો!');
      return;
    }
    await db.vakarEntries.add({
      id: `vak_${Date.now()}`,
      date: vDate,
      type: vType,
      mode: vMode,
      label: vLabel.trim() || (vType === 'in' ? 'આવક' : 'જાવક'),
      amount: round2(a),
    });
    setVLabel('');
    setVAmt('');
    triggerHaptic(16);
    onToast('વકર એન્ટ્રી સેવ થઈ!');
  };

  const addKharch = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = parseStrictNumber(kAmt) ?? 0;
    if (a <= 0) {
      triggerErrorHaptic();
      onError('ખર્ચની રકમ 0 કરતાં વધુ નાખો!');
      return;
    }
    const cleanLabel = kLabel.trim();
    if (!cleanLabel) {
      triggerErrorHaptic();
      onError('ખર્ચની વિગત લખો!');
      return;
    }
    await db.kharchEntries.add({
      id: `kh_${Date.now()}`,
      date: kDate,
      category: kCategory,
      person: kCategory === 'ghar' ? kPerson : undefined,
      label: cleanLabel,
      amount: round2(a),
    });
    setKLabel('');
    setKAmt('');
    triggerHaptic(16);
    onToast(
      kCategory === 'ghar'
        ? `ઘર ખર્ચ (${kPerson}) સેવ થયો!`
        : 'દુકાન ખર્ચ સેવ થયો!'
    );
  };

  return (
    <section className="space-y-3">
      <div className="grid grid-cols-3 rounded-2xl bg-[var(--ios-fill)] p-1">
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('dudh'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${sub === 'dudh' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          દૂધ / છાશ
        </button>
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('vakar'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${sub === 'vakar' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          વકર / રોકડ
        </button>
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('kharch'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${sub === 'kharch' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          ખર્ચ (દુકાન/ઘર)
        </button>
      </div>

      {sub === 'dudh' && (
        <div className="space-y-3">
          <div className="ios-card flex items-center justify-between px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-[var(--ios-label-2)]">કુલ દૂધ / છાશ</p>
              <p className="text-lg font-bold tabular-nums text-[var(--ios-blue)]">{dudhSummary.liters} L</p>
            </div>
            <p className="text-lg font-bold tabular-nums text-[var(--ios-green)]">{formatRupee(dudhSummary.amount)}</p>
          </div>
          <form onSubmit={addDudh} noValidate className="ios-card grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">
            <input type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
            <select value={dShift} onChange={(e) => setDShift(e.target.value as 'સવાર' | 'સાંજ')} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm">
              <option value="સવાર">સવાર</option>
              <option value="સાંજ">સાંજ</option>
            </select>
            <input type="text" value={dItem} onChange={(e) => setDItem(e.target.value)} placeholder="દૂધ / છાશ" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
            <input type="text" inputMode="decimal" value={dLiters} onChange={(e) => setDLiters(sanitizeDecimal(e.target.value))} placeholder="લિટર *" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums" />
            <input type="text" inputMode="decimal" value={dRate} onChange={(e) => setDRate(sanitizeDecimal(e.target.value))} placeholder="ભાવ ₹/L" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums" />
            <button type="submit" className="key-press-fx col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white sm:col-span-5">
              <Plus className="h-4 w-4" /> ઉમેરો
            </button>
          </form>
          <div className="ios-card divide-y divide-[var(--ios-separator)]">
            {dudhEntries.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-semibold">{e.item} • {e.shift}</p>
                  <p className="text-xs text-[var(--ios-label-2)] tabular-nums">{formatGujDate(e.date)} • {e.liters} L × ₹{e.rate}</p>
                </div>
                <div className="flex items-center gap-2">
                  <strong className="tabular-nums text-[var(--ios-blue)]">{formatRupee(e.amount)}</strong>
                  <button type="button" onClick={() => db.dudhEntries.delete(e.id)} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'vakar' && (
        <div className="space-y-3">
          <div className="ios-card grid grid-cols-3 gap-2 p-3 text-center">
            <div><p className="text-[11px] text-[var(--ios-label-2)]">આવક</p><p className="font-bold tabular-nums text-[var(--ios-green)]">{formatRupee(vakarSummary.totalIn)}</p></div>
            <div><p className="text-[11px] text-[var(--ios-label-2)]">જાવક</p><p className="font-bold tabular-nums text-[var(--ios-red)]">{formatRupee(vakarSummary.totalOut)}</p></div>
            <div><p className="text-[11px] text-[var(--ios-label-2)]">ચોખ્ખું</p><p className="font-bold tabular-nums text-[var(--ios-blue)]">{formatRupee(vakarSummary.net)}</p></div>
          </div>
          <form onSubmit={addVakar} noValidate className="ios-card grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">
            <input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
            <select value={vType} onChange={(e) => setVType(e.target.value as 'in' | 'out')} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm">
              <option value="in">આવક (+)</option>
              <option value="out">જાવક (−)</option>
            </select>
            <select value={vMode} onChange={(e) => setVMode(e.target.value as 'Cash' | 'UPI')} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm">
              <option value="Cash">રોકડ</option>
              <option value="UPI">UPI</option>
            </select>
            <input type="text" value={vLabel} onChange={(e) => setVLabel(e.target.value)} placeholder="વિગત" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
            <input type="text" inputMode="decimal" value={vAmt} onChange={(e) => setVAmt(sanitizeDecimal(e.target.value))} placeholder="રકમ ₹ *" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums" />
            <button type="submit" className="key-press-fx col-span-2 rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white sm:col-span-5">
              + વકર ઉમેરો
            </button>
          </form>
          <div className="ios-card divide-y divide-[var(--ios-separator)]">
            {vakarEntries.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-semibold">{e.label} • {e.mode}</p>
                  <p className="text-xs text-[var(--ios-label-2)]">{formatGujDate(e.date)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <strong className={`tabular-nums ${e.type === 'in' ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                    {e.type === 'in' ? '+' : '−'}{formatRupee(e.amount)}
                  </strong>
                  <button type="button" onClick={() => db.vakarEntries.delete(e.id)} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'kharch' && (
        <div className="space-y-3">
          {/* Expense Breakdown Summary */}
          <div className="ios-card grid grid-cols-2 gap-2 p-3 text-center sm:grid-cols-5">
            <div className="rounded-xl bg-[var(--ios-red-bg)] p-2">
              <p className="text-[10px] font-semibold text-[var(--ios-red)]">કુલ ખર્ચ</p>
              <p className="text-sm font-bold tabular-nums text-[var(--ios-red)]">{formatRupee(kharchSummary.total)}</p>
            </div>
            <div className="rounded-xl bg-[var(--ios-amber-bg)] p-2">
              <p className="text-[10px] font-semibold text-[var(--ios-amber)]">દુકાન ખર્ચ</p>
              <p className="text-sm font-bold tabular-nums text-[var(--ios-amber)]">{formatRupee(kharchSummary.dukan)}</p>
            </div>
            <div className="rounded-xl bg-[var(--ios-blue-bg)] p-2">
              <p className="text-[10px] font-semibold text-[var(--ios-blue)]">ઘર ખર્ચ</p>
              <p className="text-sm font-bold tabular-nums text-[var(--ios-blue)]">{formatRupee(kharchSummary.ghar)}</p>
            </div>
            <div className="rounded-xl bg-[var(--ios-fill)] p-2">
              <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">રાજનીશ</p>
              <p className="text-sm font-bold tabular-nums text-[var(--ios-label)]">{formatRupee(kharchSummary.rajnish)}</p>
            </div>
            <div className="col-span-2 rounded-xl bg-[var(--ios-fill)] p-2 sm:col-span-1">
              <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">ચંદ્રેશ</p>
              <p className="text-sm font-bold tabular-nums text-[var(--ios-label)]">{formatRupee(kharchSummary.chandresh)}</p>
            </div>
          </div>

          {/* Add Expense Form */}
          <form onSubmit={addKharch} noValidate className="ios-card space-y-2.5 p-3">
            {/* Category Toggle: દુકાન / ઘર */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--ios-fill)] p-1">
              <button
                type="button"
                onClick={() => { triggerHaptic(10); setKCategory('dukan'); }}
                className={`key-press-fx inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold sm:text-sm ${
                  kCategory === 'dukan'
                    ? 'bg-[var(--ios-surface)] text-[var(--ios-amber)] ios-shadow'
                    : 'text-[var(--ios-label-2)]'
                }`}
              >
                <Store className="h-4 w-4" /> દુકાન ખર્ચ
              </button>
              <button
                type="button"
                onClick={() => { triggerHaptic(10); setKCategory('ghar'); }}
                className={`key-press-fx inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold sm:text-sm ${
                  kCategory === 'ghar'
                    ? 'bg-[var(--ios-surface)] text-[var(--ios-blue)] ios-shadow'
                    : 'text-[var(--ios-label-2)]'
                }`}
              >
                <Home className="h-4 w-4" /> ઘર ખર્ચ
              </button>
            </div>

            {/* Brothers Selector (only for ઘર ખર્ચ) */}
            {kCategory === 'ghar' && (
              <div className="grid grid-cols-2 gap-2">
                {(['રાજનીશ', 'ચંદ્રેશ'] as GharPerson[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => { triggerHaptic(10); setKPerson(p); }}
                    className={`key-press-fx inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold sm:text-sm ${
                      kPerson === p
                        ? 'border-[var(--ios-blue)] bg-[var(--ios-blue-bg)] text-[var(--ios-blue)]'
                        : 'border-[var(--ios-separator)] bg-[var(--ios-surface)] text-[var(--ios-label-2)]'
                    }`}
                  >
                    <User className="h-3.5 w-3.5" /> {p}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input type="date" value={kDate} onChange={(e) => setKDate(e.target.value)} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
              <input
                type="text"
                value={kLabel}
                onChange={(e) => setKLabel(e.target.value)}
                placeholder={kCategory === 'dukan' ? 'દુકાન ખર્ચ વિગત (લાઈટ/ભાડું/ચા)' : `ઘર ખર્ચ વિગત (${kPerson})`}
                className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm"
              />
              <input
                type="text"
                inputMode="decimal"
                value={kAmt}
                onChange={(e) => setKAmt(sanitizeDecimal(e.target.value))}
                placeholder="રકમ ₹ *"
                className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <button type="submit" className="key-press-fx w-full rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white">
              + {kCategory === 'dukan' ? 'દુકાન ખર્ચ ઉમેરો' : `ઘર ખર્ચ (${kPerson}) ઉમેરો`}
            </button>
          </form>

          {/* Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', 'બધા'],
              ['dukan', 'દુકાન'],
              ['ghar', 'ઘર (બંને)'],
              ['રાજનીશ', 'રાજનીશ'],
              ['ચંદ્રેશ', 'ચંદ્રેશ'],
            ] as [KharchFilter, string][]).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => { triggerHaptic(8); setKFilter(k); }}
                className={`key-press-fx rounded-full px-3 py-1 text-xs font-bold ${
                  kFilter === k
                    ? 'bg-[var(--ios-blue)] text-white'
                    : 'bg-[var(--ios-fill)] text-[var(--ios-label-2)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Expense List */}
          <div className="ios-card divide-y divide-[var(--ios-separator)]">
            {filteredKharch.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-[var(--ios-label-2)]">કોઈ ખર્ચ નોંધાયેલ નથી.</p>
            ) : (
              filteredKharch.map((e) => {
                const isGhar = e.category === 'ghar';
                return (
                  <div key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{e.label}</span>
                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${isGhar ? 'bg-[var(--ios-blue-bg)] text-[var(--ios-blue)]' : 'bg-[var(--ios-amber-bg)] text-[var(--ios-amber)]'}`}>
                          {isGhar ? `ઘર${e.person ? ` • ${e.person}` : ''}` : 'દુકાન'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ios-label-2)]">{formatGujDate(e.date)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="tabular-nums text-[var(--ios-red)]">{formatRupee(e.amount)}</strong>
                      <button type="button" onClick={() => db.kharchEntries.delete(e.id)} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
};
