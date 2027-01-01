import React, { useState } from 'react';
import { Cloud, Eye, EyeOff, RotateCcw, Shield, Sparkles, Trash2, X } from 'lucide-react';
import { clearAllLocalData, db, exportBackupJson, importBackupJson, importFromCV3IndexedDB, logAudit } from '../db';
import type { AuditEntry, Bill, Customer, DudhEntry, MasterItem, TrashEntry } from '../types';
import { formatRupee, round2 } from '../utils/gujarati';
import { isCloudSyncConfigured } from '../sync/config';
import { getSavedShopCredentials, saveShopCredentials, silentPullCloudSync, silentPushCloudSync } from '../sync/cloudSync';

interface Props {
  open: boolean;
  onClose: () => void;
  bills: Bill[];
  masterItems: MasterItem[];
  customers: Customer[];
  dudhEntries: DudhEntry[];
  trash: TrashEntry[];
  auditLogs: AuditEntry[];
  onToast: (msg: string) => void;
}

export const SecurityAndToolsModal: React.FC<Props> = ({
  open,
  onClose,
  bills,
  masterItems,
  customers,
  dudhEntries,
  trash,
  auditLogs,
  onToast,
}) => {
  const [pane, setPane] = useState<'qa' | 'trash' | 'log' | 'sync'>('qa');
  const [answer, setAnswer] = useState('નીચેના કોઈ પણ બટન પર ક્લિક કરો — હું લાઈવ ડેટા પરથી તરત જવાબ આપીશ.');
  const creds = getSavedShopCredentials();
  const [shopCode, setShopCode] = useState(creds.shopCode);
  const [pin, setPin] = useState(creds.pin);
  const [showPin, setShowPin] = useState(false);

  if (!open) return null;

  const askQuick = (q: string) => {
    if (q === 'profit') {
      const sell = round2(bills.reduce((s, b) => s + b.totalSelling, 0));
      const buy = round2(bills.reduce((s, b) => s + b.totalBuying, 0));
      setAnswer(`કુલ વેચાણ: ${formatRupee(sell)} • કુલ ખરીદી: ${formatRupee(buy)} • ચોખ્ખો નફો: ${formatRupee(sell - buy)}`);
    } else if (q === 'low') {
      const lows = masterItems.filter((i) => i.stockQty <= i.lowStockThreshold);
      setAnswer(lows.length ? `ઓછો સ્ટોક (${lows.length}): ${lows.map((x) => `${x.name} (${x.stockQty})`).join(', ')}` : 'બધો સ્ટોક પૂરતો છે!');
    } else if (q === 'udhar') {
      const billDue = bills.reduce((s, b) => s + (b.dueAmount || 0), 0);
      const custDue = customers.reduce((s, c) => s + (c.udharBalance || 0), 0);
      setAnswer(`બિલ બાકી ઉધાર: ${formatRupee(billDue)} • ગ્રાહક ખાતા ઉધાર: ${formatRupee(custDue)}`);
    } else if (q === 'milk') {
      const l = round2(dudhEntries.reduce((s, e) => s + e.liters, 0));
      const amt = round2(dudhEntries.reduce((s, e) => s + e.amount, 0));
      setAnswer(`દૂધ/છાશ કુલ: ${l} L • રકમ: ${formatRupee(amt)}`);
    }
  };

  const restoreTrash = async (t: TrashEntry) => {
    await db.bills.put(t.bill);
    await db.trash.delete(t.id);
    await logAudit('રિસ્ટોર', t.bill.dealerName);
    onToast('બિલ રિસ્ટોર થયું!');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4">
      <div className="ios-card flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--ios-separator)] px-4 py-3">
          <h3 className="flex items-center gap-2 font-bold text-[var(--ios-label)]">
            <Shield className="h-4 w-4 text-[var(--ios-blue)]" /> ટૂલ્સ &amp; સુરક્ષા
          </h3>
          <button type="button" onClick={onClose} className="rounded-full bg-[var(--ios-fill)] p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 bg-[var(--ios-fill)] p-1 text-xs font-bold">
          <button type="button" onClick={() => setPane('qa')} className={`rounded-lg py-1.5 ${pane === 'qa' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}>Q&amp;A</button>
          <button type="button" onClick={() => setPane('trash')} className={`rounded-lg py-1.5 ${pane === 'trash' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}>Trash ({trash.length})</button>
          <button type="button" onClick={() => setPane('log')} className={`rounded-lg py-1.5 ${pane === 'log' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}>Log</button>
          <button type="button" onClick={() => setPane('sync')} className={`rounded-lg py-1.5 ${pane === 'sync' ? 'bg-[var(--ios-surface)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}>Sync</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {pane === 'qa' && (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => askQuick('profit')} className="rounded-full bg-[var(--ios-blue-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-blue)]">કુલ નફો</button>
                <button type="button" onClick={() => askQuick('low')} className="rounded-full bg-[var(--ios-amber-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-amber)]">ઓછો સ્ટોક</button>
                <button type="button" onClick={() => askQuick('udhar')} className="rounded-full bg-[var(--ios-red-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-red)]">કુલ ઉધાર</button>
                <button type="button" onClick={() => askQuick('milk')} className="rounded-full bg-[var(--ios-green-bg)] px-3 py-1.5 text-xs font-bold text-[var(--ios-green)]">દૂધ હિસાબ</button>
              </div>
              <div className="rounded-2xl bg-[var(--ios-surface-2)] p-3 text-sm leading-relaxed text-[var(--ios-label)]">
                <Sparkles className="mb-1 h-4 w-4 text-[var(--ios-blue)]" />
                {answer}
              </div>
            </>
          )}

          {pane === 'trash' && (
            trash.length === 0 ? (
              <p className="text-center text-sm text-[var(--ios-label-2)]">Trash ખાલી છે.</p>
            ) : (
              <div className="space-y-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm('Trash માંના બધા બિલ કાયમ માટે કાઢી નાખવા છે?')) return;
                      await db.trash.clear();
                      onToast('Trash સાફ થઈ ગયું!');
                    }}
                    className="rounded-full bg-[var(--ios-red-bg)] px-3 py-1 text-xs font-bold text-[var(--ios-red)]"
                  >
                    બધા સાફ કરો (Clear All)
                  </button>
                </div>
                {trash.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--ios-surface-2)] p-2.5 text-xs">
                    <div>
                      <p className="font-bold">{t.bill.dealerName}</p>
                      <p className="text-[var(--ios-label-2)]">{formatRupee(t.bill.totalSelling)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => restoreTrash(t)} className="inline-flex items-center gap-1 rounded-full bg-[var(--ios-green-bg)] px-2.5 py-1 font-bold text-[var(--ios-green)]">
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await db.trash.delete(t.id);
                          onToast('બિલ કાયમ માટે હટાવ્યું');
                        }}
                        className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]"
                        aria-label="કાયમ માટે હટાવો"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {pane === 'log' && (
            auditLogs.length === 0 ? (
              <p className="text-center text-sm text-[var(--ios-label-2)]">હજુ કોઈ લોગ નથી.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {auditLogs.slice(0, 20).map((l) => (
                  <div key={l.id} className="flex justify-between gap-2 rounded-lg bg-[var(--ios-surface-2)] px-2.5 py-2">
                    <span><strong>{l.action}:</strong> {l.detail}</span>
                    <span className="shrink-0 text-[var(--ios-label-3)]">{l.ts}</span>
                  </div>
                ))}
              </div>
            )
          )}

          {pane === 'sync' && (
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2 rounded-xl bg-[var(--ios-surface-2)] p-3 text-xs text-[var(--ios-label-2)]">
                <Cloud className="h-4 w-4 shrink-0 text-[var(--ios-blue)]" />
                <span>
                  {isCloudSyncConfigured()
                    ? 'Silent Cloud Sync સક્રિય છે — Shop Code + PIN નાખો.'
                    : 'હાલમાં 100% Offline મોડ ચાલુ છે.'}
                </span>
              </div>
              <input type="text" value={shopCode} onChange={(e) => setShopCode(e.target.value)} placeholder="Shop Code (દા.ત. SKD01)" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm" />
              <div className="flex items-center gap-1.5 rounded-xl bg-[var(--ios-fill)] px-3 py-1">
                <input
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="PIN"
                  className="w-full bg-transparent py-1 text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="p-1 text-[var(--ios-label-2)]"
                  aria-label="PIN બતાવો / છુપાવો"
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { saveShopCredentials(shopCode, pin); onToast('Shop Code & PIN સેવ થયા!'); }} className="flex-1 rounded-xl bg-[var(--ios-blue)] py-2 text-xs font-bold text-white">સેવ કરો</button>
                <button type="button" onClick={async () => { const r = await silentPushCloudSync(); onToast(r.ok ? 'Cloud પર સિંક થયું!' : 'Offline / credentials બાકી છે'); }} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-xs font-bold">Push</button>
                <button type="button" onClick={async () => { const r = await silentPullCloudSync(); onToast(r.ok ? 'Cloud માંથી અપડેટ થયું!' : 'Offline / credentials બાકી છે'); }} className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-xs font-bold">Pull</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const json = await exportBackupJson();
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `krishna-dairy-cv4-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                    onToast('JSON બેકઅપ ડાઉનલોડ થયું!');
                  }}
                  className="rounded-xl bg-[var(--ios-green-bg)] py-2.5 text-xs font-bold text-[var(--ios-green)]"
                >
                  📥 JSON બેકઅપ લો
                </button>
                <label className="flex cursor-pointer items-center justify-center rounded-xl bg-[var(--ios-amber-bg)] py-2.5 text-xs font-bold text-[var(--ios-amber)]">
                  📤 JSON રિસ્ટોર
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const res = await importBackupJson(await file.text());
                        onToast(`રિસ્ટોર: ${res.bills} બિલ, ${res.items} વસ્તુ`);
                      } catch {
                        onToast('અમાન્ય JSON ફાઈલ!');
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await importFromCV3IndexedDB();
                    onToast(`CV3 માંથી લાવ્યું: ${res.bills} બિલ, ${res.items} વસ્તુ`);
                  } catch {
                    onToast('CV3 IndexedDB મળ્યું નથી (અલગ બ્રાઉઝર/પોર્ટ હોય તો JSON બેકઅપ વાપરો)');
                  }
                }}
                className="w-full rounded-xl bg-[var(--ios-blue-bg)] py-2.5 text-xs font-bold text-[var(--ios-blue)]"
              >
                CV3 IndexedDB માંથી ડેટા લાવો (1-Click)
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm('શું તમે બધો લોકલ ડેટા કાયમ માટે સાફ કરવા માંગો છો?')) return;
                  await clearAllLocalData();
                  onToast('બધો ડેટા સાફ થઈ ગયો!');
                  onClose();
                }}
                className="mt-3 w-full rounded-xl bg-[var(--ios-red-bg)] py-2.5 text-xs font-bold text-[var(--ios-red)]"
              >
                બધો ડેટા સાફ કરો (Clear All Data)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
