import React, { useMemo, useState } from 'react';
import { Home, Pencil, Plus, Store, Trash2, User } from 'lucide-react';
import { db, todayISO } from '../db';
import type { Bill, DudhEntry, GharPerson, KharchCategory, KharchEntry, VakarEntry } from '../types';
import { formatGujDate, formatRupee, parseStrictNumber, round2, sanitizeDecimal } from '../utils/gujarati';
import { triggerErrorHaptic, triggerHaptic } from '../utils/photo';

interface Props {
  mode?: 'dudh' | 'vakar' | 'kharch';
  bills?: Bill[];
  dudhEntries: DudhEntry[];
  vakarEntries: VakarEntry[];
  kharchEntries: KharchEntry[];
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}

type KharchFilter = 'all' | 'dukan' | 'ghar' | 'રજનીશ' | 'ચંદ્રેશ';

interface CrateCol {
  id: string;
  label: string;
  crateSize: 24 | 48;
  rate: number;
  buyRate: number;
  morningCrates: string;
  eveningCrates: string;
}

const DEFAULT_CRATE_COLS: CrateCol[] = [
  { id: 'c1', label: 'દૂધ 500ml', crateSize: 24, rate: 30, buyRate: 27, morningCrates: '5', eveningCrates: '3' },
  { id: 'c2', label: 'દૂધ આખું', crateSize: 24, rate: 38, buyRate: 34, morningCrates: '1', eveningCrates: '2' },
  { id: 'c3', label: 'છાશ નાની', crateSize: 24, rate: 30, buyRate: 26, morningCrates: '1', eveningCrates: '3' },
  { id: 'c4', label: 'છાશ મોટી', crateSize: 24, rate: 17, buyRate: 14, morningCrates: '1', eveningCrates: '0.5' },
];

export const DairyCashTab: React.FC<Props> = ({
  mode,
  bills = [],
  dudhEntries,
  vakarEntries,
  kharchEntries,
  onToast,
  onError,
}) => {
  const [sub, setSub] = useState<'dudh' | 'vakar' | 'kharch'>(mode ?? 'dudh');
  const activeSub = mode ?? sub;
  const [openVakarDates, setOpenVakarDates] = useState<Record<string, boolean>>({});

  // Editable Crate & Shift Calculator state
  const [crateCols, setCrateCols] = useState<CrateCol[]>(() => {
    try {
      const saved = localStorage.getItem('cv4_dudh_crates');
      if (!saved) return DEFAULT_CRATE_COLS;
      const parsed = JSON.parse(saved) as Partial<CrateCol>[];
      return DEFAULT_CRATE_COLS.map((def, i) => ({
        ...def,
        ...(parsed[i] ?? {}),
        morningCrates: parsed[i]?.morningCrates ?? def.morningCrates,
        eveningCrates: parsed[i]?.eveningCrates ?? def.eveningCrates,
        crateSize: parsed[i]?.crateSize === 48 ? 48 : 24,
      }));
    } catch {
      return DEFAULT_CRATE_COLS;
    }
  });
  const [crateAdj, setCrateAdj] = useState<string>(() => localStorage.getItem('cv4_dudh_adj') ?? '0');

  const addCrateCol = () => {
    triggerHaptic(10);
    setCrateCols((prev) => {
      const next: CrateCol[] = [
        ...prev,
        {
          id: `c_${Date.now()}`,
          label: `વસ્તુ ${prev.length + 1}`,
          crateSize: 24,
          rate: 0,
          buyRate: 0,
          morningCrates: '0',
          eveningCrates: '0',
        },
      ];
      localStorage.setItem('cv4_dudh_crates', JSON.stringify(next));
      return next;
    });
  };

  const removeCrateCol = (id: string) => {
    triggerHaptic(10);
    setCrateCols((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((c) => c.id !== id);
      localStorage.setItem('cv4_dudh_crates', JSON.stringify(next));
      return next;
    });
  };

  const updateCrateCol = (id: string, patch: Partial<CrateCol>) => {
    setCrateCols((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
      localStorage.setItem('cv4_dudh_crates', JSON.stringify(next));
      return next;
    });
  };

  const crateTotals = useMemo(() => {
    let morningTotal = 0;
    let eveningTotal = 0;
    let totalBuy = 0;
    const colTotals = crateCols.map((c) => {
      const size = c.crateSize || 24;
      const fullCrate = round2((c.rate || 0) * size);
      const fullBuyCrate = round2((c.buyRate || 0) * size);
      const mC = parseFloat(c.morningCrates) || 0;
      const eC = parseFloat(c.eveningCrates) || 0;
      const totalCrates = round2(mC + eC);
      const mAmt = round2(mC * fullCrate);
      const eAmt = round2(eC * fullCrate);
      const totalAmt = round2(totalCrates * fullCrate);
      totalBuy += round2(totalCrates * fullBuyCrate);
      morningTotal += mAmt;
      eveningTotal += eAmt;
      return { id: c.id, totalCrates, fullCrate, mAmt, eAmt, totalAmt };
    });
    const combined = round2(colTotals.reduce((s, x) => s + x.totalAmt, 0));
    const adj = parseStrictNumber(crateAdj) ?? 0;
    const netTotal = round2(combined - adj);
    const netProfit = round2(netTotal - totalBuy);
    const profitPct = totalBuy > 0 ? round2((netProfit / totalBuy) * 100) : 0;
    return { colTotals, morningTotal: round2(morningTotal), eveningTotal: round2(eveningTotal), combined, adj, netTotal, totalBuy: round2(totalBuy), netProfit, profitPct };
  }, [crateCols, crateAdj]);

  // Milk state
  const [dDate, setDDate] = useState(todayISO());
  const [dShift, setDShift] = useState<'સવાર' | 'સાંજ'>('સવાર');
  const [dItem, setDItem] = useState('દૂધ - આખું');
  const [dLiters, setDLiters] = useState('');
  const [dRate, setDRate] = useState('64');
  const [editingDudhId, setEditingDudhId] = useState<string | null>(null);

  // Vakar state
  const [vDate, setVDate] = useState(todayISO());
  const [vType, setVType] = useState<'in' | 'out'>('in');
  const [vMode, setVMode] = useState<'Cash' | 'UPI'>('Cash');
  const [vLabel, setVLabel] = useState('');
  const [vAmt, setVAmt] = useState('');

  // Expense state (with દુકાન / ઘર -> રજનીશ / ચંદ્રેશ)
  const [kDate, setKDate] = useState(todayISO());
  const [kCategory, setKCategory] = useState<KharchCategory>('dukan');
  const [kPerson, setKPerson] = useState<GharPerson>('રજનીશ');
  const [kLabel, setKLabel] = useState('');
  const [kAmt, setKAmt] = useState('');
  const [kFilter, setKFilter] = useState<KharchFilter>('all');

  const dudhSummary = useMemo(() => ({
    liters: round2(dudhEntries.reduce((s, e) => s + e.liters, 0)),
    amount: round2(dudhEntries.reduce((s, e) => s + e.amount, 0)),
  }), [dudhEntries]);

  const vakarSummary = useMemo(() => {
    const vakro = round2(vakarEntries.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount, 0));
    const manualOut = round2(vakarEntries.filter((e) => e.type === 'out').reduce((s, e) => s + e.amount, 0));
    const billPaid = round2(bills.reduce((s, b) => s + (b.paidAmount || 0), 0));
    const jaavak = round2(manualOut + billPaid);
    return { vakro, manualOut, billPaid, jaavak, gallo: round2(vakro - jaavak) };
  }, [vakarEntries, bills]);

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
        if (e.person === 'રજનીશ') rajnish += e.amount;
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
    await db.dudhEntries.put({
      id: editingDudhId ?? `dudh_${Date.now()}`,
      date: dDate,
      shift: dShift,
      item: dItem.trim() || 'દૂધ',
      liters: round2(l),
      rate: round2(r),
      amount: round2(l * r),
    });
    setDLiters('');
    setEditingDudhId(null);
    triggerHaptic(16);
    onToast(editingDudhId ? 'દૂધ એન્ટ્રી અપડેટ થઈ!' : 'દૂધ એન્ટ્રી સેવ થઈ!');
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
      {!mode && (
      <div className="grid grid-cols-3 rounded-2xl bg-[var(--ios-fill)] p-1">
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('dudh'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${activeSub === 'dudh' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          દૂધ / છાશ
        </button>
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('vakar'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${activeSub === 'vakar' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          વકર / રોકડ
        </button>
        <button
          type="button"
          onClick={() => { triggerHaptic(10); setSub('kharch'); }}
          className={`key-press-fx rounded-xl py-2 text-xs font-bold sm:text-sm ${activeSub === 'kharch' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
        >
          ખર્ચ (દુકાન/ઘર)
        </button>
      </div>
      )}

      {activeSub === 'dudh' && (
        <div className="space-y-3">
          {/* Editable Crate & Shift Calculator (Small=24, Large=48, Morning/Evening) */}
          <div className="ios-card space-y-2.5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--ios-label)] sm:text-sm">કેરેટ &amp; શિફ્ટ હિસાબ ({crateCols.length} વસ્તુ)</h3>
                <p className="text-[10px] text-[var(--ios-label-2)]">24/48 કેરેટ • સવાર + સાંજ</p>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums">
                <span className="rounded-lg bg-[var(--ios-blue-bg)] px-2 py-1 text-[var(--ios-blue)]">સ: {formatRupee(crateTotals.morningTotal)}</span>
                <span className="rounded-lg bg-[var(--ios-amber-bg)] px-2 py-1 text-[var(--ios-amber)]">સાં: {formatRupee(crateTotals.eveningTotal)}</span>
                <button
                  type="button"
                  onClick={addCrateCol}
                  className="key-press-fx inline-flex items-center gap-0.5 rounded-full bg-[var(--ios-green-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--ios-green)]"
                >
                  <Plus className="h-3 w-3" /> વસ્તુ
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {crateCols.map((c, idx) => {
                const ct = crateTotals.colTotals[idx];
                return (
                  <div key={`${c.id}_${idx}`} className="rounded-xl border border-[var(--ios-separator)] bg-[var(--ios-surface-2)] p-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={c.label ?? ''}
                        onChange={(e) => updateCrateCol(c.id, { label: e.target.value })}
                        placeholder="વસ્તુનું નામ"
                        className="min-w-0 flex-1 rounded-lg bg-[var(--ios-surface)] px-2 py-1 text-xs font-bold text-[var(--ios-label)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateCrateCol(c.id, { crateSize: c.crateSize === 24 ? 48 : 24 })}
                        className="rounded-lg bg-[var(--ios-fill)] px-1.5 py-1 text-[10px] font-bold text-[var(--ios-label)]"
                        title="કેરેટ સાઇઝ બદલો (24 / 48)"
                      >
                        {c.crateSize}
                      </button>
                      <span className="rounded-md bg-[var(--ios-blue-bg)] px-1.5 py-1 text-[10px] font-bold tabular-nums text-[var(--ios-blue)]">
                        {formatRupee(ct.fullCrate)}
                      </span>
                      {crateCols.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeCrateCol(c.id)}
                          className="rounded-full bg-[var(--ios-red-bg)] p-1 text-[var(--ios-red)]"
                          aria-label="હટાવો"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-5 gap-1 text-[10px]">
                      <label className="flex flex-col rounded-lg bg-[var(--ios-surface)] px-1.5 py-1">
                        <span className="text-[9px] font-bold text-[var(--ios-blue)]">વેચાણ ₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={c.rate || ''}
                          onChange={(e) => updateCrateCol(c.id, { rate: parseStrictNumber(sanitizeDecimal(e.target.value)) ?? 0 })}
                          placeholder="0"
                          className="w-full bg-transparent text-xs font-bold tabular-nums focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col rounded-lg bg-[var(--ios-surface)] px-1.5 py-1">
                        <span className="text-[9px] font-bold text-[var(--ios-amber)]">પડતર ₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={c.buyRate || ''}
                          onChange={(e) => updateCrateCol(c.id, { buyRate: parseStrictNumber(sanitizeDecimal(e.target.value)) ?? 0 })}
                          placeholder="0"
                          className="w-full bg-transparent text-xs font-bold tabular-nums focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col rounded-lg bg-[var(--ios-surface)] px-1.5 py-1">
                        <span className="text-[9px] font-bold text-[var(--ios-blue)]">સવાર</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={c.morningCrates ?? ''}
                          onChange={(e) => updateCrateCol(c.id, { morningCrates: sanitizeDecimal(e.target.value) })}
                          placeholder="0"
                          className="w-full bg-transparent text-xs font-bold tabular-nums focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col rounded-lg bg-[var(--ios-surface)] px-1.5 py-1">
                        <span className="text-[9px] font-bold text-[var(--ios-amber)]">સાંજ</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={c.eveningCrates ?? ''}
                          onChange={(e) => updateCrateCol(c.id, { eveningCrates: sanitizeDecimal(e.target.value) })}
                          placeholder="0"
                          className="w-full bg-transparent text-xs font-bold tabular-nums focus:outline-none"
                        />
                      </label>
                      <div className="flex flex-col justify-center rounded-lg bg-[var(--ios-green-bg)] px-1.5 py-1 text-right tabular-nums">
                        <span className="text-[9px] font-bold text-[var(--ios-green)]">{ct.totalCrates} કેરેટ</span>
                        <span className="text-[11px] font-bold text-[var(--ios-green)]">{formatRupee(ct.totalAmt)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-xs font-bold tabular-nums">
              <span>કુલ: {formatRupee(crateTotals.combined)}</span>
              <label className="flex items-center gap-1">
                <span className="text-[var(--ios-red)]">બાદ (−) ₹:</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={crateAdj}
                  onChange={(e) => {
                    const v = sanitizeDecimal(e.target.value);
                    setCrateAdj(v);
                    localStorage.setItem('cv4_dudh_adj', v);
                  }}
                  className="w-20 rounded-lg bg-[var(--ios-surface)] px-2 py-1 text-xs tabular-nums focus:outline-none"
                />
              </label>
              <span className="text-sm text-[var(--ios-green)]">ચોખ્ખું: {formatRupee(crateTotals.netTotal)}</span>
              <span className={`text-xs ${crateTotals.netProfit >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                {crateTotals.netProfit >= 0 ? 'નફો' : 'ખોટ'}: {formatRupee(crateTotals.netProfit)} ({crateTotals.profitPct}%)
              </span>
              <button
                type="button"
                onClick={async () => {
                  const totalCrates = crateTotals.colTotals.reduce((s, x) => s + x.totalCrates, 0);
                  await db.dudhEntries.add({
                    id: `dudh_crate_${Date.now()}`,
                    date: dDate,
                    shift: 'સવાર',
                    item: `કેરેટ હિસાબ (${totalCrates} કેરેટ • બાદ ₹${crateTotals.adj})`,
                    liters: totalCrates,
                    rate: crateTotals.netTotal,
                    amount: crateTotals.netTotal,
                  });
                  triggerHaptic(16);
                  onToast(`દૂધ કેરેટ હિસાબ સેવ થયો: ${formatRupee(crateTotals.netTotal)}`);
                }}
                className="rounded-xl bg-[var(--ios-blue)] px-3 py-1.5 text-xs font-bold text-white"
              >
                સેવ કરો
              </button>
            </div>
          </div>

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
              <Plus className="h-4 w-4" /> {editingDudhId ? 'અપડેટ કરો' : 'ઉમેરો'}
            </button>
          </form>
          <div className="ios-card divide-y divide-[var(--ios-separator)]">
            {dudhEntries.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-semibold">{e.item} • {e.shift}</p>
                  <p className="text-xs text-[var(--ios-label-2)] tabular-nums">{formatGujDate(e.date)} • {e.liters} L × ₹{e.rate}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <strong className="tabular-nums text-[var(--ios-blue)]">{formatRupee(e.amount)}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDudhId(e.id);
                      setDDate(e.date);
                      setDShift(e.shift);
                      setDItem(e.item);
                      setDLiters(String(e.liters));
                      setDRate(String(e.rate));
                      triggerHaptic(10);
                    }}
                    className="rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]"
                    aria-label="સુધારો"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => db.dudhEntries.delete(e.id)} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSub === 'vakar' && (
        <div className="space-y-3">
          <div className="ios-card grid grid-cols-3 gap-2 p-3 text-center">
            <div><p className="text-[11px] font-semibold text-[var(--ios-label-2)]">1. વકરો</p><p className="font-bold tabular-nums text-[var(--ios-green)]">{formatRupee(vakarSummary.vakro)}</p></div>
            <div><p className="text-[11px] font-semibold text-[var(--ios-label-2)]">2. જાવક</p><p className="font-bold tabular-nums text-[var(--ios-red)]">{formatRupee(vakarSummary.jaavak)}</p><p className="text-[9px] text-[var(--ios-label-3)]">(બિલ: {formatRupee(vakarSummary.billPaid)})</p></div>
            <div><p className="text-[11px] font-semibold text-[var(--ios-label-2)]">3. ગલ્લો</p><p className={`font-bold tabular-nums ${vakarSummary.gallo >= 0 ? 'text-[var(--ios-blue)]' : 'text-[var(--ios-red)]'}`}>{formatRupee(vakarSummary.gallo)}</p></div>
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
          {/* Date-wise collapsible Vakra groups (same style as Bills) */}
          <div className="space-y-2.5">
            {(() => {
              const map = new Map<string, VakarEntry[]>();
              for (const e of vakarEntries) {
                const k = e.date || 'unknown';
                if (!map.has(k)) map.set(k, []);
                map.get(k)!.push(e);
              }
              const groups = Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
              if (groups.length === 0) {
                return <div className="ios-card px-4 py-6 text-center text-sm text-[var(--ios-label-2)]">કોઈ વકરો એન્ટ્રી નથી.</div>;
              }
              return groups.map(([dateKey, list], gi) => {
                const isOpen = openVakarDates[dateKey] ?? gi === 0;
                const dIn = round2(list.filter((x) => x.type === 'in').reduce((s, x) => s + x.amount, 0));
                const dOut = round2(list.filter((x) => x.type === 'out').reduce((s, x) => s + x.amount, 0));
                const dNet = round2(dIn - dOut);
                return (
                  <div key={dateKey} className="ios-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenVakarDates((p) => ({ ...p, [dateKey]: !isOpen }))}
                      className="flex w-full flex-wrap items-center justify-between gap-2 bg-[var(--ios-surface-2)] px-3.5 py-2.5 text-left"
                    >
                      <span className="font-bold text-[var(--ios-label)]">{isOpen ? '▾' : '▸'} {formatGujDate(dateKey)} ({list.length})</span>
                      <div className="flex gap-1.5 text-[11px] font-bold tabular-nums">
                        <span className="rounded bg-[var(--ios-green-bg)] px-1.5 py-0.5 text-[var(--ios-green)]">+{formatRupee(dIn)}</span>
                        <span className="rounded bg-[var(--ios-red-bg)] px-1.5 py-0.5 text-[var(--ios-red)]">−{formatRupee(dOut)}</span>
                        <span className="rounded bg-[var(--ios-blue-bg)] px-1.5 py-0.5 text-[var(--ios-blue)]">ગલ્લો {formatRupee(dNet)}</span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-[var(--ios-separator)]">
                        {list.map((e) => (
                          <div key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                            <div>
                              <p className="font-semibold">{e.label} • {e.mode}</p>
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
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {activeSub === 'kharch' && (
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
              <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">રજનીશ</p>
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
                {(['રજનીશ', 'ચંદ્રેશ'] as GharPerson[]).map((p) => (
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
              ['રજનીશ', 'રજનીશ'],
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
