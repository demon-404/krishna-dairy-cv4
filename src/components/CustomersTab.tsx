import React, { useMemo, useState } from 'react';
import { MessageCircle, Pencil, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { db, logAudit, todayISO } from '../db';
import type { Customer } from '../types';
import { formatRupee, round2, sanitizeDecimal, sanitizeInt } from '../utils/gujarati';
import { triggerHaptic } from '../utils/photo';

interface Props {
  customers: Customer[];
  onToast: (msg: string) => void;
}

export const CustomersTab: React.FC<Props> = ({ customers, onToast }) => {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [udhar, setUdhar] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMode, setPayMode] = useState<'Cash' | 'UPI'>('Cash');
  const [payNote, setPayNote] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.village.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalUdhar = useMemo(
    () => round2(customers.reduce((s, c) => s + (c.udharBalance || 0), 0)),
    [customers]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const existing = editingId ? customers.find((x) => x.id === editingId) : undefined;
    const obj: Customer = {
      id: editingId ?? `cust_${Date.now()}`,
      name: clean,
      phone: phone.trim(),
      village: village.trim(),
      udharBalance: round2(parseFloat(udhar) || 0),
      payments: existing?.payments ?? [],
      notes: existing?.notes ?? '',
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await db.customers.put(obj);
    await logAudit(editingId ? 'ગ્રાહક સુધારો' : 'નવો ગ્રાહક', clean);
    setName(''); setPhone(''); setVillage(''); setUdhar(''); setEditingId(null);
    triggerHaptic(15);
    onToast(editingId ? 'ગ્રાહક અપડેટ થયો!' : 'ગ્રાહક ઉમેરાયો!');
  };

  const handleUdharPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCustomer) return;
    const amt = round2(parseFloat(payAmt) || 0);
    if (amt <= 0) return;
    const nextBal = round2(Math.max(0, (payCustomer.udharBalance || 0) - amt));
    const payments = [
      {
        id: `pay_${Date.now()}`,
        date: todayISO(),
        amount: amt,
        mode: payMode,
        note: payNote.trim(),
      },
      ...(payCustomer.payments ?? []),
    ];
    await db.customers.update(payCustomer.id, { udharBalance: nextBal, payments });
    await logAudit('ઉધાર જમા', `${payCustomer.name}: ₹${amt} (${payMode})`);
    setPayCustomer(null); setPayAmt(''); setPayNote('');
    triggerHaptic(16);
    onToast(`જમા થયું: ${formatRupee(amt)}`);
  };

  const sendWhatsApp = (c: Customer) => {
    const cleanPhone = c.phone.replace(/[^0-9]/g, '');
    const msg = encodeURIComponent(
      `નમસ્તે ${c.name},\nશ્રી ક્રિષ્ના ડેરી & ગ્રોસરી તરફથી વિનંતી છે કે આપની બાકી ઉધાર રકમ ${formatRupee(c.udharBalance)} જમા કરાવવા વિનંતી. આભાર!`
    );
    const url = cleanPhone
      ? `https://wa.me/91${cleanPhone.slice(-10)}?text=${msg}`
      : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank', 'noopener');
  };

  return (
    <section className="space-y-3">
      <div className="ios-card flex items-center justify-between px-4 py-3">
        <div>
          <p className="text-xs font-semibold text-[var(--ios-label-2)]">કુલ ગ્રાહક ઉધાર</p>
          <p className="text-xl font-bold tabular-nums text-[var(--ios-red)]">{formatRupee(totalUdhar)}</p>
        </div>
        <span className="rounded-full bg-[var(--ios-fill)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--ios-label-2)]">
          {customers.length} ગ્રાહક
        </span>
      </div>

      <form onSubmit={handleSave} className="ios-card grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
        <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="ગ્રાહકનું નામ *" className="col-span-2 rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none sm:col-span-1" />
        <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(sanitizeInt(e.target.value))} placeholder="મોબાઈલ" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums focus:outline-none" />
        <input type="text" value={village} onChange={(e) => setVillage(e.target.value)} placeholder="ગામ / વિસ્તાર" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none" />
        <input type="text" inputMode="decimal" value={udhar} onChange={(e) => setUdhar(sanitizeDecimal(e.target.value))} placeholder="બાકી ઉધાર ₹" className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums focus:outline-none" />
        <button type="submit" className="col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white sm:col-span-4">
          <Plus className="h-4 w-4" /> {editingId ? 'ગ્રાહક અપડેટ કરો' : 'ગ્રાહક ઉમેરો'}
        </button>
      </form>

      <div className="flex items-center gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2">
        <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ગ્રાહક, ગામ કે મોબાઈલ શોધો..." className="w-full bg-transparent text-sm focus:outline-none" />
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {filtered.length === 0 ? (
          <div className="ios-card col-span-full px-4 py-8 text-center text-sm text-[var(--ios-label-2)]">કોઈ ગ્રાહક મળ્યો નથી.</div>
        ) : (
          filtered.map((c) => (
            <div key={c.id} className="ios-card space-y-2.5 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[var(--ios-label)]">{c.name}</h3>
                  <p className="text-xs text-[var(--ios-label-2)]">{[c.phone, c.village].filter(Boolean).join(' • ') || 'વિગત નથી'}</p>
                </div>
                <span className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${c.udharBalance > 0 ? 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]' : 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]'}`}>
                  {c.udharBalance > 0 ? `બાકી ${formatRupee(c.udharBalance)}` : 'ચૂકતે'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {c.udharBalance > 0 && (
                  <>
                    <button type="button" onClick={() => { setPayCustomer(c); setPayAmt(''); setPayMode('Cash'); setPayNote(''); }} className="inline-flex items-center gap-1 rounded-full bg-[var(--ios-green-bg)] px-3 py-1 text-xs font-bold text-[var(--ios-green)]">
                      <Wallet className="h-3.5 w-3.5" /> જમા
                    </button>
                    <button type="button" onClick={() => sendWhatsApp(c)} className="inline-flex items-center gap-1 rounded-full bg-[var(--ios-blue-bg)] px-3 py-1 text-xs font-bold text-[var(--ios-blue)]">
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </button>
                  </>
                )}
                <button type="button" onClick={() => { setEditingId(c.id); setName(c.name); setPhone(c.phone); setVillage(c.village); setUdhar(String(c.udharBalance)); }} className="ml-auto rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]" aria-label="સુધારો">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={async () => { if (confirm(`"${c.name}" કાઢી નાખવા છે?`)) { await db.customers.delete(c.id); onToast('ગ્રાહક હટાવ્યો'); } }} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]" aria-label="કાઢી નાખો">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {payCustomer && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4">
          <form onSubmit={handleUdharPayment} className="ios-card w-full max-w-md space-y-3 rounded-t-3xl p-4 md:rounded-3xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[var(--ios-label)]">ઉધાર જમા — {payCustomer.name}</h3>
              <button type="button" onClick={() => setPayCustomer(null)} className="rounded-full bg-[var(--ios-fill)] p-1.5"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs font-semibold text-[var(--ios-red)]">બાકી રકમ: {formatRupee(payCustomer.udharBalance)}</p>
            <input type="text" inputMode="decimal" required value={payAmt} onChange={(e) => setPayAmt(sanitizeDecimal(e.target.value))} placeholder="જમા રકમ ₹" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2.5 tabular-nums focus:outline-none" />
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--ios-fill)] p-1">
              {(['Cash', 'UPI'] as const).map((m) => (
                <button key={m} type="button" onClick={() => setPayMode(m)} className={`rounded-lg py-1.5 text-sm font-semibold ${payMode === m ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}>
                  {m === 'Cash' ? 'રોકડ (Cash)' : 'UPI'}
                </button>
              ))}
            </div>
            <input type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="નોંધ (વૈકલ્પિક)" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none" />
            {(payCustomer.payments?.length ?? 0) > 0 && (
              <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl bg-[var(--ios-surface-2)] p-2 text-xs">
                {payCustomer.payments!.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex justify-between tabular-nums">
                    <span>{p.date} • {p.mode}</span>
                    <strong className="text-[var(--ios-green)]">+{formatRupee(p.amount)}</strong>
                  </div>
                ))}
              </div>
            )}
            <button type="submit" className="w-full rounded-xl bg-[var(--ios-blue)] py-2.5 text-sm font-bold text-white">રકમ જમા કરો</button>
          </form>
        </div>
      )}
    </section>
  );
};
