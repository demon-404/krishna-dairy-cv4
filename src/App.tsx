import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileEdit,
  MessageCircle,
  Milk,
  Moon,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Shield,
  ShoppingBag,
  Store,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import {
  db,
  exportBackupJson,
  importBackupJson,
  moveBillToTrash,
  normalizePartyKey,
  seedInitialDataIfEmpty,
} from './db';
import type { Bill, Dealer, DraftBill, MasterItem } from './types';
import { calcMarginPct, formatGujDate, formatRupee, round2, sanitizeDecimal, smartMatchMasterItems } from './utils/gujarati';
import { triggerErrorHaptic, triggerHaptic } from './utils/photo';
import { TopBhaavSearch } from './components/TopBhaavSearch';
import { BillSheet } from './components/BillSheet';
import { DraftsTab } from './components/DraftsTab';
import { CustomersTab } from './components/CustomersTab';
import { DairyCashTab } from './components/DairyCashTab';
import { MonthlyReportTab } from './components/MonthlyReportTab';
import { SecurityAndToolsModal } from './components/SecurityAndToolsModal';
import { GlobalGujTranslit } from './components/GlobalGujTranslit';
import { silentPullCloudSync, silentPushCloudSync, checkRemoteSyncAvailable } from './sync/cloudSync';

type TabKey = 'bills' | 'drafts' | 'dealers' | 'customers' | 'dairy' | 'vakar' | 'kharch' | 'report' | 'master' | 'more';

export const App: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('bills');
  const [dark, setDark] = useState<boolean>(() => localStorage.getItem('cv4_theme') === 'dark');
  const [cv2Mode, setCv2Mode] = useState<boolean>(() => localStorage.getItem('cv4_ui_mode') === 'cv2');
  const [hideTotals, setHideTotals] = useState<boolean>(() => localStorage.getItem('cv4_privacy') === '1');
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const [syncPromptOpen, setSyncPromptOpen] = useState(false);
  const [backupDismissed, setBackupDismissed] = useState<boolean>(() => {
    const today = new Date().toISOString().slice(0, 10);
    return localStorage.getItem('cv4_last_backup_date') === today || localStorage.getItem('cv4_backup_dismiss_date') === today;
  });
  const [tipIndex, setTipIndex] = useState(0);

  const [billSheetOpen, setBillSheetOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [resumeDraft, setResumeDraft] = useState<DraftBill | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);

  const [selectedDealerKey, setSelectedDealerKey] = useState<string | null>(null);
  const [editingDealer, setEditingDealer] = useState<{ id: string; name: string; phone: string; notes: string } | null>(null);
  const [dealerPayAmt, setDealerPayAmt] = useState('');
  const [dealerPayMode, setDealerPayMode] = useState<'Cash' | 'UPI'>('Cash');

  const [billSearch, setBillSearch] = useState('');
  const [period, setPeriod] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [udharOnly, setUdharOnly] = useState(false);
  const [allExpanded, setAllExpanded] = useState(false);
  const [dealerSearch, setDealerSearch] = useState('');
  const [newDealerName, setNewDealerName] = useState('');
  const [newDealerPhone, setNewDealerPhone] = useState('');
  const [newDealerNotes, setNewDealerNotes] = useState('');
  const [hiddenDealers, setHiddenDealers] = useState<string[]>(() => {
    try {
      const s = localStorage.getItem('cv4_hidden_dealers');
      return s ? (JSON.parse(s) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [masterSearch, setMasterSearch] = useState('');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [expandedBills, setExpandedBills] = useState<Record<string, boolean>>({});

  // Quick add/edit Master Item state
  const [mName, setMName] = useState('');
  const [mUnit, setMUnit] = useState<MasterItem['baseUnit']>('kg');
  const [mBuy, setMBuy] = useState('');
  const [mSell, setMSell] = useState('');
  const [mStock, setMStock] = useState('');
  const [editingMasterId, setEditingMasterId] = useState<string | null>(null);

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const bills = useLiveQuery(() => db.bills.orderBy('date').reverse().toArray(), []) ?? [];
  const drafts = useLiveQuery(() => db.drafts.orderBy('savedAt').reverse().toArray(), []) ?? [];
  const masterItems = useLiveQuery(() => db.masterItems.orderBy('name').toArray(), []) ?? [];
  const dealers = useLiveQuery(() => db.dealers.orderBy('name').toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) ?? [];
  const dudhEntries = useLiveQuery(() => db.dudhEntries.orderBy('date').reverse().toArray(), []) ?? [];
  const vakarEntries = useLiveQuery(() => db.vakarEntries.orderBy('date').reverse().toArray(), []) ?? [];
  const kharchEntries = useLiveQuery(() => db.kharchEntries.orderBy('date').reverse().toArray(), []) ?? [];
  const trash = useLiveQuery(() => db.trash.orderBy('deletedAt').reverse().toArray(), []) ?? [];
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('id').reverse().toArray(), []) ?? [];

  useEffect(() => {
    void seedInitialDataIfEmpty();
    void silentPullCloudSync();
    const checkSync = () => {
      void checkRemoteSyncAvailable().then((hasNew) => {
        if (hasNew) setSyncPromptOpen(true);
      });
    };
    const onOnline = () => {
      void silentPushCloudSync().then(() => checkSync());
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkSync();
    };
    checkSync();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('cv4_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    document.documentElement.classList.toggle('cv2-mode', cv2Mode);
    localStorage.setItem('cv4_ui_mode', cv2Mode ? 'cv2' : 'ios');
  }, [cv2Mode]);

  // Global keyboard-safe auto-center scroll on input focus (mobile friendly)
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target;
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        window.setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 220);
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  useEffect(() => {
    localStorage.setItem('cv4_privacy', hideTotals ? '1' : '0');
  }, [hideTotals]);

  const showToast = (msg: string) => {
    setToast({ msg, kind: 'ok' });
    window.clearTimeout((window as unknown as { __cv4t?: number }).__cv4t);
    (window as unknown as { __cv4t?: number }).__cv4t = window.setTimeout(() => setToast(null), 2400);
  };

  const showError = (msg: string) => {
    triggerErrorHaptic();
    setToast({ msg, kind: 'error' });
    window.clearTimeout((window as unknown as { __cv4t?: number }).__cv4t);
    (window as unknown as { __cv4t?: number }).__cv4t = window.setTimeout(() => setToast(null), 3500);
  };

  const mask = (val: string) => (hideTotals ? '••••' : val);

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);
    const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

    return bills.filter((b) => {
      if (udharOnly && !(b.dueAmount > 0)) return false;
      if (period === 'today' && b.date !== today) return false;
      if (period === 'week' && b.date < weekAgo) return false;
      if (period === 'month' && !b.date.startsWith(monthPrefix)) return false;
      if (!q) return true;
      const hitHeader =
        b.dealerName.toLowerCase().includes(q) ||
        (b.billNumber || '').toLowerCase().includes(q) ||
        b.date.includes(q);
      const hitItem = b.items.some((it) => it.name.toLowerCase().includes(q));
      return hitHeader || hitItem;
    });
  }, [bills, billSearch, period, udharOnly]);

  const summary = useMemo(() => {
    const buy = round2(filteredBills.reduce((s, b) => s + (b.totalBuying || 0), 0));
    const sell = round2(filteredBills.reduce((s, b) => s + (b.totalSelling || 0), 0));
    const margin = round2(sell - buy);
    const marginPct = calcMarginPct(buy, sell);
    const due = round2(filteredBills.reduce((s, b) => s + (b.dueAmount || 0), 0));
    return { buy, sell, margin, marginPct, due };
  }, [filteredBills]);

  const dateGroups = useMemo(() => {
    const map = new Map<string, Bill[]>();
    for (const b of filteredBills) {
      const k = b.date || 'unknown';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(b);
    }
    return Array.from(map.entries()).map(([dateKey, list]) => ({
      dateKey,
      bills: list,
      buy: round2(list.reduce((s, b) => s + b.totalBuying, 0)),
      sell: round2(list.reduce((s, b) => s + b.totalSelling, 0)),
      margin: round2(list.reduce((s, b) => s + b.totalMargin, 0)),
    }));
  }, [filteredBills]);

  const dealerRows = useMemo(() => {
    const map = new Map<
      string,
      Dealer & { billsCount: number; buy: number; sell: number; margin: number; due: number }
    >();
    for (const d of dealers) {
      map.set(d.key, { ...d, billsCount: 0, buy: 0, sell: 0, margin: 0, due: 0 });
    }
    for (const b of bills) {
      const k = normalizePartyKey(b.dealerName);
      if (!k) continue;
      if (!map.has(k)) {
        map.set(k, {
          id: `temp_${k}`,
          key: k,
          name: b.dealerName,
          phone: b.dealerPhone || '',
          notes: '',
          createdAt: b.createdAt,
          billsCount: 0,
          buy: 0,
          sell: 0,
          margin: 0,
          due: 0,
        });
      }
      const entry = map.get(k)!;
      entry.billsCount += 1;
      entry.buy = round2(entry.buy + (b.totalBuying || 0));
      entry.sell = round2(entry.sell + (b.totalSelling || 0));
      entry.margin = round2(entry.margin + (b.totalMargin || 0));
      entry.due = round2(entry.due + (b.dueAmount || 0));
    }
    const q = dealerSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((d) => !hiddenDealers.includes(d.key))
      .filter((d) => !q || d.name.toLowerCase().includes(q) || d.phone.includes(q))
      .sort((a, b) => b.sell + b.buy - (a.sell + a.buy));
  }, [dealers, bills, dealerSearch, hiddenDealers]);

  const filteredMaster = useMemo(
    () => (masterSearch.trim() ? smartMatchMasterItems(masterSearch, masterItems) : masterItems),
    [masterItems, masterSearch]
  );

  const toggleAllDateExpand = () => {
    const nextState = !allExpanded;
    setAllExpanded(nextState);
    const next: Record<string, boolean> = {};
    for (const g of dateGroups) next[g.dateKey] = nextState;
    setExpandedDates(next);
  };

  const shareBillWhatsApp = (b: Bill) => {
    const lines = b.items.map((it) => `• ${it.name} (${it.qtyText || it.qty}) = ${formatRupee(it.sellTotal)}`);
    const txt = `શ્રી ક્રિષ્ના ડેરી & ગ્રોસરી\nતારીખ: ${formatGujDate(b.date)}\nનામ: ${b.dealerName}\n\n${lines.join('\n')}\n\nકુલ ખરીદી: ${formatRupee(b.totalBuying)}\nકુલ વેચાણ: ${formatRupee(b.totalSelling)}${b.dueAmount > 0 ? `\nબાકી ઉધાર: ${formatRupee(b.dueAmount)}` : ''}`;
    const ph = b.dealerPhone.replace(/[^0-9]/g, '');
    const url = ph ? `https://wa.me/91${ph.slice(-10)}?text=${encodeURIComponent(txt)}` : `https://wa.me/?text=${encodeURIComponent(txt)}`;
    window.open(url, '_blank', 'noopener');
  };

  const handleExportBackup = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `krishna-dairy-cv4-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    localStorage.setItem('cv4_last_backup_date', new Date().toISOString().slice(0, 10));
    setBackupDismissed(true);
    showToast('બેકઅપ JSON ડાઉનલોડ થયું!');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      showToast(`રિસ્ટોર: ${res.bills} બિલ, ${res.items} વસ્તુ`);
    } catch {
      showError('અમાન્ય બેકઅપ ફાઈલ!');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = mName.trim();
    if (!name) {
      showError('વસ્તુનું નામ લખો!');
      return;
    }
    const item: MasterItem = {
      id: editingMasterId ?? `m_${Date.now()}`,
      name,
      parentGroup: 'અન્ય',
      baseUnit: mUnit,
      buyRate: round2(parseFloat(mBuy) || 0),
      sellRate: round2(parseFloat(mSell) || 0),
      stockQty: round2(parseFloat(mStock) || 0),
      lowStockThreshold: 2,
      updatedAt: new Date().toISOString(),
    };
    await db.masterItems.put(item);
    setMName(''); setMBuy(''); setMSell(''); setMStock(''); setEditingMasterId(null);
    triggerHaptic(14);
    showToast(editingMasterId ? 'વસ્તુ અપડેટ થઈ!' : 'વસ્તુ માસ્ટરમાં ઉમેરાઈ!');
  };

  return (
    <div className="min-h-dvh pb-24 md:pb-10">
      {/* Header */}
      <header className="ios-glass sticky top-0 z-40 border-b border-[var(--ios-separator)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-3 py-2 md:flex-nowrap md:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <img src="/logo.png" alt="Logo" className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-black/10 md:h-9 md:w-9" />
            <div className="min-w-0">
              <h1 className="text-[15px] font-bold leading-tight text-[var(--ios-label)] md:text-lg">
                Krishna Dairy &amp; Store <span className="text-[11px] font-bold text-[var(--ios-blue)]">CV4</span>
              </h1>
              <p className="hidden text-[11px] text-[var(--ios-label-2)] sm:block">
                Interlinked Billing • Drafts • Offline IndexedDB
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => { triggerHaptic(10); setCv2Mode((v) => !v); showToast(!cv2Mode ? 'CV2 Classic મોડ ચાલુ' : 'Apple iOS મોડ ચાલુ'); }}
              className={`flex h-8 items-center justify-center rounded-full px-2.5 text-[11px] font-bold md:h-9 ${cv2Mode ? 'bg-white text-[#0d47a1]' : 'bg-[var(--ios-fill)] text-[var(--ios-label)]'}`}
              title="UI મોડ બદલો (iOS / CV2 Classic)"
            >
              {cv2Mode ? 'CV2' : 'iOS'}
            </button>
            <button type="button" onClick={() => { triggerHaptic(10); setHideTotals((v) => !v); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-label)] md:h-9 md:w-9" aria-label="રકમ છુપાવો">
              {hideTotals ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => { triggerHaptic(10); setDark((d) => !d); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-label)] md:h-9 md:w-9" aria-label="થીમ બદલો">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => { triggerHaptic(10); setToolsOpen(true); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-label)] md:h-9 md:w-9" aria-label="સુરક્ષા & Q&A">
              <Shield className="h-4 w-4" />
            </button>
            <button type="button" onClick={handleExportBackup} className="hidden h-9 items-center gap-1 rounded-full bg-[var(--ios-fill)] px-3 text-xs font-semibold text-[var(--ios-label)] sm:inline-flex">
              <Download className="h-3.5 w-3.5" /> બેકઅપ
            </button>
            <button type="button" onClick={() => backupInputRef.current?.click()} className="hidden h-9 items-center gap-1 rounded-full bg-[var(--ios-fill)] px-3 text-xs font-semibold text-[var(--ios-label)] sm:inline-flex">
              <Upload className="h-3.5 w-3.5" /> રિસ્ટોર
            </button>
            <input ref={backupInputRef} type="file" accept=".json" className="hidden" onChange={handleImportBackup} />
            <button
              type="button"
              onClick={() => { triggerHaptic(16); setEditingBill(null); setResumeDraft(null); setBillSheetOpen(true); }}
              className="key-press-fx inline-flex h-8 items-center gap-1 rounded-full bg-[var(--ios-blue)] px-3 text-xs font-bold text-white shadow-sm md:h-9 md:px-3.5 md:text-sm"
            >
              <Plus className="h-3.5 w-3.5 md:h-4 md:w-4" /> નવું બિલ
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-3 px-3 pt-3 md:px-5">
        {tab === 'bills' && (
          <>
            <TopBhaavSearch masterItems={masterItems} onQuickToast={showToast} />

            {/* Online Sync Prompt Banner ("Sync kardu?") */}
            {syncPromptOpen && (
              <div className="ios-card flex flex-wrap items-center justify-between gap-2 bg-[var(--ios-blue-bg)] px-3.5 py-2">
                <span className="text-xs font-bold text-[var(--ios-blue)]">
                  🌐 બીજા ડિવાઈસ પરથી નવો ડેટા મળ્યો છે — Sync કરવું છે?
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await silentPullCloudSync();
                      setSyncPromptOpen(false);
                      showToast(r.ok ? '✅ Sync પૂર્ણ થયું!' : 'Sync નિષ્ફળ');
                    }}
                    className="rounded-full bg-[var(--ios-blue)] px-3 py-1 text-xs font-bold text-white"
                  >
                    હા, Sync કરો
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncPromptOpen(false)}
                    className="rounded-full bg-[var(--ios-fill)] px-2.5 py-1 text-xs font-semibold text-[var(--ios-label)]"
                  >
                    પછી
                  </button>
                </div>
              </div>
            )}

            {drafts.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--ios-amber-bg)] px-3 py-1.5">
                <span className="truncate text-xs font-bold text-[var(--ios-amber)]">
                  📝 {drafts.length} અધૂરું બિલ (Drafts) સેવ છે
                </span>
                <button
                  type="button"
                  onClick={() => { triggerHaptic(10); setTab('drafts'); }}
                  className="shrink-0 rounded-full bg-[var(--ios-amber)] px-2.5 py-0.5 text-[11px] font-bold text-white"
                >
                  જુઓ
                </button>
              </div>
            )}

            <section className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
              <div className="ios-card p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">કુલ ખરીદી</p>
                  <span className="rounded-lg bg-[var(--ios-amber-bg)] p-1 text-[var(--ios-amber)]"><ShoppingBag className="h-3.5 w-3.5" /></span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <p className="text-lg font-bold tabular-nums text-[var(--ios-amber)]">{mask(formatRupee(summary.buy))}</p>
                  {!hideTotals && summary.buy > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${summary.marginPct >= 0 ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]' : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'}`}>
                      {summary.marginPct >= 0 ? '+' : ''}{summary.marginPct}%
                    </span>
                  )}
                </div>
              </div>
              <div className="ios-card p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">કુલ વેચાણ</p>
                  <span className="rounded-lg bg-[var(--ios-blue-bg)] p-1 text-[var(--ios-blue)]"><ReceiptText className="h-3.5 w-3.5" /></span>
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--ios-blue)]">{mask(formatRupee(summary.sell))}</p>
              </div>
              <div className="ios-card p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">
                    {summary.margin >= 0 ? 'અંદાજિત નફો' : 'ખોટ (Loss)'}
                  </p>
                  <span className={`rounded-lg p-1 ${summary.margin >= 0 ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]' : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'}`}><TrendingUp className="h-3.5 w-3.5" /></span>
                </div>
                <p className={`mt-1 text-lg font-bold tabular-nums ${summary.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                  {mask(`${summary.margin >= 0 ? '+' : ''}${formatRupee(summary.margin)}`)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  setUdharOnly((v) => !v);
                  setTimeout(() => {
                    document.getElementById('bills-list-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 40);
                }}
                className={`ios-card p-3 text-left transition ${udharOnly ? 'ring-2 ring-[var(--ios-red)] bg-[var(--ios-red-bg)]/30' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">
                    બાકી ઉધાર {udharOnly ? '(ફિલ્ટર ચાલુ)' : ''}
                  </p>
                  <span className="rounded-lg bg-[var(--ios-red-bg)] p-1 text-[var(--ios-red)]"><Wallet className="h-3.5 w-3.5" /></span>
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--ios-red)]">{mask(formatRupee(summary.due))}</p>
              </button>
            </section>
            {/* Independent Vakra Summary Card (clickable -> opens date-wise Vakra) */}
            <button
              type="button"
              onClick={() => { triggerHaptic(12); setTab('vakar'); }}
              className="ios-card grid w-full grid-cols-3 gap-2 p-2.5 text-center transition hover:border-[var(--ios-blue)]/50"
            >
              <div>
                <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">1. વકરો</p>
                <p className="text-sm font-bold tabular-nums text-[var(--ios-green)]">
                  {mask(formatRupee(round2(vakarEntries.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount, 0))))}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">2. જાવક</p>
                <p className="text-sm font-bold tabular-nums text-[var(--ios-red)]">
                  {mask(formatRupee(round2(
                    vakarEntries.filter((e) => e.type === 'out').reduce((s, e) => s + e.amount, 0) +
                    bills.reduce((s, b) => s + (b.paidAmount || 0), 0)
                  )))}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-[var(--ios-label-2)]">3. ગલ્લો</p>
                <p className="text-sm font-bold tabular-nums text-[var(--ios-blue)]">
                  {mask(formatRupee(round2(
                    vakarEntries.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount, 0) -
                    vakarEntries.filter((e) => e.type === 'out').reduce((s, e) => s + e.amount, 0) -
                    bills.reduce((s, b) => s + (b.paidAmount || 0), 0)
                  )))}
                </p>
              </div>
            </button>
          </>
        )}

        {/* Desktop Tabs (7 tabs including Drafts) */}
        <nav className="ios-glass hidden grid-cols-7 rounded-2xl border border-[var(--ios-separator)] p-1 md:grid">
          {([
            ['bills', `બિલ (${bills.length})`, ReceiptText],
            ['drafts', `ડ્રાફ્ટ (${drafts.length})`, FileEdit],
            ['dealers', `વેપારી (${dealerRows.length})`, Store],
            ['customers', `ગ્રાહક (${customers.length})`, Users],
            ['dairy', 'દૂધ/ખર્ચ', Milk],
            ['report', 'રિપોર્ટ', BarChart3],
            ['master', `માસ્ટર (${masterItems.length})`, Package],
          ] as [TabKey, string, React.FC<{ className?: string }>][]).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => { triggerHaptic(8); setTab(k); }}
              className={`key-press-fx inline-flex items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${tab === k ? 'bg-[var(--ios-surface)] text-[var(--ios-label)] ios-shadow' : 'text-[var(--ios-label-2)]'}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>

        {/* TAB: ALL BILLS */}
        {tab === 'bills' && (
          <section id="bills-list-section" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2">
                <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
                <input type="search" value={billSearch} onChange={(e) => setBillSearch(e.target.value)} placeholder="બિલ નં / તારીખ / વેપારી / વસ્તુ શોધો..." className="w-full bg-transparent text-sm focus:outline-none" />
              </div>
              <select value={period} onChange={(e) => setPeriod(e.target.value as 'all' | 'today' | 'week' | 'month')} className="rounded-xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-xs font-semibold">
                <option value="all">બધો સમય</option>
                <option value="today">આજનું</option>
                <option value="week">છેલ્લા 7 દિવસ</option>
                <option value="month">આ મહિનો</option>
              </select>
              <button
                type="button"
                onClick={toggleAllDateExpand}
                className={`key-press-fx rounded-xl px-3 py-2 text-xs font-bold transition ${
                  allExpanded
                    ? 'bg-[var(--ios-blue)] text-white'
                    : 'bg-[var(--ios-fill)] text-[var(--ios-label)]'
                }`}
              >
                {allExpanded ? 'બધા બંધ' : 'બધા ખોલો'}
              </button>
            </div>

            {dateGroups.length === 0 ? (
              <div className="ios-card px-4 py-10 text-center text-sm text-[var(--ios-label-2)]">
                કોઈ બિલ મળ્યું નથી — ઉપરના &ldquo;+ નવું બિલ&rdquo; બટનથી શરૂ કરો.
              </div>
            ) : (
              dateGroups.map((g, gi) => {
                const openDate = expandedDates[g.dateKey] ?? gi === 0;
                return (
                  <div key={g.dateKey} className="ios-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedDates((p) => ({ ...p, [g.dateKey]: !openDate }))}
                      className="flex w-full flex-wrap items-center justify-between gap-2 bg-[var(--ios-surface-2)] px-3.5 py-2.5 text-left"
                    >
                      <div className="flex items-center gap-2">
                        {openDate ? <ChevronDown className="h-4 w-4 text-[var(--ios-blue)]" /> : <ChevronRight className="h-4 w-4 text-[var(--ios-label-2)]" />}
                        <span className="font-bold text-[var(--ios-label)]">{formatGujDate(g.dateKey)}</span>
                        <span className="rounded-full bg-[var(--ios-fill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ios-label-2)]">{g.bills.length} બિલ</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs font-bold tabular-nums">
                        <span className="rounded-lg bg-[var(--ios-amber-bg)] px-2 py-0.5 text-[var(--ios-amber)]">ખ {mask(formatRupee(g.buy))}</span>
                        <span className="rounded-lg bg-[var(--ios-blue-bg)] px-2 py-0.5 text-[var(--ios-blue)]">વ {mask(formatRupee(g.sell))}</span>
                        <span className={`rounded-lg px-2 py-0.5 ${g.margin >= 0 ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]' : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'}`}>
                          {mask(`${g.margin >= 0 ? '+' : ''}${formatRupee(g.margin)}`)}
                        </span>
                      </div>
                    </button>

                    {openDate && (
                      <div className="divide-y divide-[var(--ios-separator)]">
                        {g.bills.map((b) => {
                          const isOpen = !!expandedBills[b.id];
                          const bPct = calcMarginPct(b.totalBuying, b.totalSelling);
                          return (
                            <div key={b.id} className="p-3">
                              <div onClick={() => setExpandedBills((p) => ({ ...p, [b.id]: !isOpen }))} className="cursor-pointer space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="truncate font-bold text-[var(--ios-label)]">{b.dealerName}</span>
                                    {b.billNumber && <span className="rounded-md bg-[var(--ios-fill)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ios-label-2)]">#{b.billNumber}</span>}
                                    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${b.paymentMode === 'Udhar' ? 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]' : 'bg-[var(--ios-fill)] text-[var(--ios-label-2)]'}`}>
                                      {b.paymentMode === 'Cash' ? 'રોકડ' : b.paymentMode === 'UPI' ? 'UPI' : `ઉધાર${b.dueAmount > 0 ? ` (${formatRupee(b.dueAmount)})` : ''}`}
                                    </span>
                                    {b.totalMargin < 0 && <span className="rounded-md bg-[var(--ios-red-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ios-red)]">ખોટ</span>}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                    <button type="button" onClick={() => shareBillWhatsApp(b)} className="rounded-full bg-[var(--ios-green-bg)] p-1.5 text-[var(--ios-green)]" aria-label="WhatsApp"><MessageCircle className="h-3.5 w-3.5" /></button>
                                    <button type="button" onClick={() => { triggerHaptic(12); setEditingBill(b); setResumeDraft(null); setBillSheetOpen(true); }} className="rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]" aria-label="સુધારો"><Pencil className="h-3.5 w-3.5" /></button>
                                    <button type="button" onClick={async () => { if (confirm('આ બિલ Trash માં મોકલવું છે?')) { await moveBillToTrash(b); showToast('બિલ Trash માં મોકલ્યું'); } }} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]" aria-label="કાઢી નાખો"><Trash2 className="h-3.5 w-3.5" /></button>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded-lg bg-[var(--ios-amber-bg)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--ios-amber)]">
                                    ખ {mask(formatRupee(b.totalBuying))} {!hideTotals && b.totalBuying > 0 ? `(${bPct}%)` : ''}
                                  </span>
                                  <span className="rounded-lg bg-[var(--ios-blue-bg)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--ios-blue)]">વ {mask(formatRupee(b.totalSelling))}</span>
                                  <span className={`rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${b.totalMargin >= 0 ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]' : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'}`}>
                                    {mask(`${b.totalMargin >= 0 ? '+' : ''}${formatRupee(b.totalMargin)}`)}
                                  </span>
                                </div>
                              </div>

                              {isOpen && (
                                <div className="mt-2.5 overflow-x-auto rounded-xl border border-[var(--ios-separator)]">
                                  <table className="w-full text-xs">
                                    <thead className="bg-[var(--ios-surface-2)] text-[var(--ios-label-2)]">
                                      <tr>
                                        <th className="px-2.5 py-2 text-left">વસ્તુ</th>
                                        <th className="px-2 py-2 text-right">વજન</th>
                                        <th className="px-2 py-2 text-right">ખરીદી</th>
                                        <th className="px-2 py-2 text-right">વેચાણ</th>
                                        <th className="px-2.5 py-2 text-right">નફો</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--ios-separator)] tabular-nums">
                                      {b.items.map((it) => (
                                        <tr key={it.id}>
                                          <td className="px-2.5 py-2 font-semibold">{it.name}</td>
                                          <td className="px-2 py-2 text-right">{it.qtyText || it.qty}</td>
                                          <td className="px-2 py-2 text-right text-[var(--ios-amber)]">{formatRupee(it.buyTotal)}</td>
                                          <td className="px-2 py-2 text-right text-[var(--ios-blue)]">{formatRupee(it.sellTotal)}</td>
                                          <td className={`px-2.5 py-2 text-right font-bold ${it.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>{it.margin >= 0 ? '+' : ''}{formatRupee(it.margin)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {b.remarks && <p className="border-t border-[var(--ios-separator)] px-2.5 py-1.5 text-xs text-[var(--ios-label-2)]">નોંધ: {b.remarks}</p>}
                                  {b.photoDataUrl && <div className="border-t border-[var(--ios-separator)] p-2"><img src={b.photoDataUrl} alt="બિલ ફોટો" className="max-h-40 rounded-lg object-contain" /></div>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        )}

        {/* TAB: DRAFTS (Dedicated incomplete bills section) */}
        {tab === 'drafts' && (
          <DraftsTab
            drafts={drafts}
            onResume={(d) => {
              setEditingBill(null);
              setResumeDraft(d);
              setBillSheetOpen(true);
            }}
            onToast={showToast}
          />
        )}

        {/* TAB: DEALERS */}
        {tab === 'dealers' && (
          <section className="space-y-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = newDealerName.trim();
                if (!clean) {
                  showError('વેપારીનું નામ લખો!');
                  return;
                }
                const key = normalizePartyKey(clean);
                const obj: Dealer = {
                  id: `dealer_${Date.now()}`,
                  key,
                  name: clean,
                  phone: newDealerPhone.replace(/[^0-9]/g, ''),
                  notes: newDealerNotes.trim(),
                  createdAt: new Date().toISOString(),
                };
                await db.dealers.put(obj);
                setHiddenDealers((prev) => {
                  const next = prev.filter((k) => k !== key);
                  localStorage.setItem('cv4_hidden_dealers', JSON.stringify(next));
                  return next;
                });
                setNewDealerName('');
                setNewDealerPhone('');
                setNewDealerNotes('');
                triggerHaptic(14);
                showToast(`વેપારી ઉમેરાયા: ${clean}`);
              }}
              className="ios-card grid grid-cols-2 gap-2 p-3 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={newDealerName}
                onChange={(e) => setNewDealerName(e.target.value)}
                placeholder="નવો વેપારી નામ *"
                className="col-span-2 rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none sm:col-span-1"
              />
              <input
                type="tel"
                inputMode="tel"
                value={newDealerPhone}
                onChange={(e) => setNewDealerPhone(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="મોબાઈલ"
                className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums focus:outline-none"
              />
              <input
                type="text"
                value={newDealerNotes}
                onChange={(e) => setNewDealerNotes(e.target.value)}
                placeholder="નોંધ (વૈકલ્પિક)"
                className="rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none"
              />
              <button type="submit" className="key-press-fx col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white sm:col-span-1">
                <Plus className="h-4 w-4" /> ઉમેરો
              </button>
            </form>
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2">
              <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
              <input type="search" value={dealerSearch} onChange={(e) => setDealerSearch(e.target.value)} placeholder="વેપારી નામ કે મોબાઈલ શોધો..." className="w-full bg-transparent text-sm focus:outline-none" />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {dealerRows.map((d) => (
                <div key={d.key} onClick={() => setSelectedDealerKey(d.key)} className="ios-card cursor-pointer space-y-2.5 p-3.5 transition hover:border-[var(--ios-blue)]/50">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ios-blue-bg)] text-base font-bold text-[var(--ios-blue)]">{d.name.charAt(0)}</div>
                      <div className="min-w-0">
                        <h3 className="truncate font-bold text-[var(--ios-label)]">{d.name}</h3>
                        {d.phone && <p className="text-xs tabular-nums text-[var(--ios-label-2)]">{d.phone}</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <span className="rounded-full bg-[var(--ios-fill)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--ios-label-2)]">{d.billsCount} બિલ</span>
                      <button type="button" onClick={() => setEditingDealer({ id: d.id, name: d.name, phone: d.phone, notes: d.notes || '' })} className="rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]" aria-label="વેપારી સુધારો"><Pencil className="h-3.5 w-3.5" /></button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm(`"${d.name}" વેપારી કાઢી નાખવા છે?`)) {
                            if (!d.id.startsWith('temp_')) await db.dealers.delete(d.id);
                            setHiddenDealers((prev) => {
                              const next = prev.includes(d.key) ? prev : [...prev, d.key];
                              localStorage.setItem('cv4_hidden_dealers', JSON.stringify(next));
                              return next;
                            });
                            if (selectedDealerKey === d.key) setSelectedDealerKey(null);
                            triggerHaptic(12);
                            showToast('વેપારી હટાવ્યા');
                          }
                        }}
                        className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]"
                        aria-label="વેપારી કાઢી નાખો"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                    <div className="rounded-xl bg-[var(--ios-amber-bg)] py-1.5"><p className="text-[10px] text-[var(--ios-amber)]">ખરીદી</p><p className="font-bold text-[var(--ios-amber)]">{mask(formatRupee(d.buy))}</p></div>
                    <div className="rounded-xl bg-[var(--ios-blue-bg)] py-1.5"><p className="text-[10px] text-[var(--ios-blue)]">વેચાણ</p><p className="font-bold text-[var(--ios-blue)]">{mask(formatRupee(d.sell))}</p></div>
                    <div className={`rounded-xl py-1.5 ${d.margin >= 0 ? 'bg-[var(--ios-green-bg)]' : 'bg-[var(--ios-red-bg)]'}`}><p className={`text-[10px] ${d.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>{d.margin >= 0 ? 'નફો' : 'ખોટ'}</p><p className={`font-bold ${d.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>{mask(`${d.margin >= 0 ? '+' : ''}${formatRupee(d.margin)}`)}</p></div>
                  </div>
                  {d.due > 0 && <p className="rounded-lg bg-[var(--ios-red-bg)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--ios-red)]">બાકી ઉધાર: {mask(formatRupee(d.due))}</p>}
                  <p className="text-right text-[11px] font-semibold text-[var(--ios-blue)]">બિલ જોવા ક્લિક કરો →</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'customers' && <CustomersTab customers={customers} onToast={showToast} />}

        {tab === 'dairy' && (
          <DairyCashTab
            mode="dudh"
            bills={bills}
            dudhEntries={dudhEntries}
            vakarEntries={vakarEntries}
            kharchEntries={kharchEntries}
            onToast={showToast}
            onError={showError}
          />
        )}

        {tab === 'vakar' && (
          <DairyCashTab
            mode="vakar"
            bills={bills}
            dudhEntries={dudhEntries}
            vakarEntries={vakarEntries}
            kharchEntries={kharchEntries}
            onToast={showToast}
            onError={showError}
          />
        )}

        {tab === 'kharch' && (
          <DairyCashTab
            mode="kharch"
            bills={bills}
            dudhEntries={dudhEntries}
            vakarEntries={vakarEntries}
            kharchEntries={kharchEntries}
            onToast={showToast}
            onError={showError}
          />
        )}

        {tab === 'more' && (
          <section className="ios-card divide-y divide-[var(--ios-separator)] overflow-hidden">
            {([
              ['drafts', `ડ્રાફ્ટ (${drafts.length})`, 'અધૂરા બિલ સેવ અને ચાલુ રાખો'],
              ['vakar', 'વકરો / જાવક / ગલ્લો', 'તારીખ મુજબ અલગ હિસાબ'],
              ['kharch', 'ખર્ચ (દુકાન / ઘર)', 'રજનીશ અને ચંદ્રેશ માટે અલગ'],
              ['customers', `ગ્રાહક (${customers.length})`, 'ગ્રાહક ઉધાર ખાતું અને જમા'],
              ['report', 'રિપોર્ટ (મહિના ની ખરીદી)', 'ઓટો-અપડેટ ગ્રાફ અને સારાંશ'],
            ] as [TabKey, string, string][]).map(([k, title, sub]) => (
              <button
                key={k}
                type="button"
                onClick={() => { triggerHaptic(10); setTab(k); }}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-[var(--ios-fill)]"
              >
                <div>
                  <p className="text-sm font-bold text-[var(--ios-label)]">{title}</p>
                  <p className="text-[11px] text-[var(--ios-label-2)]">{sub}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--ios-label-2)]" />
              </button>
            ))}
          </section>
        )}

        {tab === 'report' && <MonthlyReportTab bills={bills} />}

        {tab === 'master' && (
          <section className="space-y-3">
            <form id="master-edit-form" onSubmit={handleSaveMaster} className="ios-card scroll-mt-20 space-y-2.5 p-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ios-label)]">
                  {editingMasterId ? '✏️ વસ્તુ સુધારો' : '📦 નવી વસ્તુ ઉમેરો (Vastu Master)'}
                </h2>
                {editingMasterId && (
                  <button
                    type="button"
                    onClick={() => { setEditingMasterId(null); setMName(''); setMBuy(''); setMSell(''); setMStock(''); }}
                    className="rounded-full bg-[var(--ios-fill)] px-2.5 py-1 text-[11px] font-bold text-[var(--ios-label-2)]"
                  >
                    રદ કરો
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <label className="col-span-2 space-y-0.5 sm:col-span-2">
                  <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">વસ્તુનું નામ *</span>
                  <input type="text" required value={mName} onChange={(e) => setMName(e.target.value)} placeholder="દા.ત. મગ / ખાંડ" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">યુનિટ</span>
                  <select value={mUnit} onChange={(e) => setMUnit(e.target.value as MasterItem['baseUnit'])} className="w-full rounded-xl bg-[var(--ios-fill)] px-2.5 py-2 text-sm">
                    <option value="kg">kg</option><option value="L">L</option><option value="pcs">pcs</option><option value="pack">pack</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold text-[var(--ios-amber)]">ખરીદ ₹</span>
                  <input type="text" inputMode="decimal" value={mBuy} onChange={(e) => setMBuy(sanitizeDecimal(e.target.value))} placeholder="0" className="w-full rounded-xl bg-[var(--ios-amber-bg)]/50 px-3 py-2 text-sm font-bold tabular-nums text-[var(--ios-amber)] focus:outline-none" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold text-[var(--ios-blue)]">વેચાણ ₹</span>
                  <input type="text" inputMode="decimal" value={mSell} onChange={(e) => setMSell(sanitizeDecimal(e.target.value))} placeholder="0" className="w-full rounded-xl bg-[var(--ios-blue-bg)]/50 px-3 py-2 text-sm font-bold tabular-nums text-[var(--ios-blue)] focus:outline-none" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">સ્ટોક</span>
                  <input type="text" inputMode="decimal" value={mStock} onChange={(e) => setMStock(sanitizeDecimal(e.target.value))} placeholder="0" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums focus:outline-none" />
                </label>
              </div>
              <button type="submit" className="key-press-fx w-full rounded-xl bg-[var(--ios-blue)] py-2.5 text-sm font-bold text-white">
                {editingMasterId ? 'વસ્તુ અપડેટ કરો' : '+ વસ્તુ માસ્ટરમાં ઉમેરો'}
              </button>
            </form>
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2">
              <Search className="h-4 w-4 text-[var(--ios-label-2)]" />
              <input type="search" value={masterSearch} onChange={(e) => setMasterSearch(e.target.value)} placeholder="માસ્ટર વસ્તુ શોધો... (mag / મગ)" className="w-full bg-transparent text-sm focus:outline-none" />
            </div>
            {(() => {
              const dupMap = new Map<string, MasterItem[]>();
              for (const it of masterItems) {
                const k = it.name.trim().toLowerCase().replace(/\s+/g, ' ');
                if (!dupMap.has(k)) dupMap.set(k, []);
                dupMap.get(k)!.push(it);
              }
              const dups = Array.from(dupMap.entries()).filter(([, list]) => list.length > 1);
              if (dups.length === 0) return null;
              return (
                <div className="ios-card space-y-2 border border-[var(--ios-amber)]/60 bg-[var(--ios-amber-bg)] p-3">
                  <p className="text-xs font-bold text-[var(--ios-amber)]">
                    ⚠️ માસ્ટરમાં {dups.length} ડુપ્લિકેટ નામ મળ્યા — મર્જ કરો:
                  </p>
                  {dups.map(([key, list]) => {
                    const totalStock = round2(list.reduce((s, x) => s + (x.stockQty || 0), 0));
                    const sameLogic = list.every(
                      (x) => x.baseUnit === list[0].baseUnit && x.buyRate === list[0].buyRate && x.sellRate === list[0].sellRate
                    );
                    return (
                      <div key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ios-surface)] px-2.5 py-2 text-xs">
                        <div>
                          <p className="font-bold text-[var(--ios-label)]">{list[0].name} ({list.length} વખત)</p>
                          <p className="text-[10px] text-[var(--ios-label-2)]">
                            {sameLogic ? 'સમાન ભાવ/યુનિટ — સુરક્ષિત મર્જ' : 'ભાવ/યુનિટ અલગ છે — મર્જ કરતાં પહેલાં ચકાસો'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const keep = { ...list[0], stockQty: totalStock, updatedAt: new Date().toISOString() };
                            await db.masterItems.put(keep);
                            await db.masterItems.bulkDelete(list.slice(1).map((x) => x.id));
                            triggerHaptic(16);
                            showToast(`મર્જ થયું: ${keep.name} (કુલ સ્ટોક: ${totalStock})`);
                          }}
                          className="rounded-lg bg-[var(--ios-blue)] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          મર્જ કરો (Combine)
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <div className="ios-card divide-y divide-[var(--ios-separator)]">
              {filteredMaster.map((it) => (
                <div key={it.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[var(--ios-label)]">{it.name}</p>
                    <p className={`text-[11px] tabular-nums ${it.stockQty <= it.lowStockThreshold ? 'font-bold text-[var(--ios-red)]' : 'text-[var(--ios-label-2)]'}`}>સ્ટોક: {it.stockQty} {it.baseUnit}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 text-[11px] font-bold tabular-nums">
                    <span className="rounded-lg bg-[var(--ios-amber-bg)] px-1.5 py-1 text-[var(--ios-amber)]">ખ {formatRupee(it.buyRate)}</span>
                    <span className="rounded-lg bg-[var(--ios-blue-bg)] px-1.5 py-1 text-[var(--ios-blue)]">વ {formatRupee(it.sellRate)}/{it.baseUnit}</span>
                    <button type="button" onClick={() => { setEditingMasterId(it.id); setMName(it.name); setMUnit(it.baseUnit); setMBuy(String(it.buyRate)); setMSell(String(it.sellRate)); setMStock(String(it.stockQty)); triggerHaptic(10); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]" aria-label="સુધારો"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={async () => { if (confirm(`"${it.name}" કાઢી નાખવી છે?`)) { await db.masterItems.delete(it.id); showToast('વસ્તુ હટાવી'); } }} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]" aria-label="કાઢી નાખો"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Bar: 1. બિલ, 2. માસ્ટર, 3. વેપારી, 4. દૂધ, 5. વધુ */}
      <nav className="ios-glass fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[var(--ios-separator)] pb-[env(safe-area-inset-bottom)] md:hidden">
        {([
          ['bills', 'બિલ', ReceiptText],
          ['master', 'માસ્ટર', Package],
          ['dealers', 'વેપારી', Store],
          ['dairy', 'દૂધ', Milk],
        ] as [TabKey, string, React.FC<{ className?: string }>][]).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => { triggerHaptic(8); setTab(k); }}
            className={`key-press-fx flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${tab === k ? 'text-[var(--ios-blue)]' : 'text-[var(--ios-label-2)]'}`}
          >
            <Icon className="h-4 w-4" />
            <span className="truncate">{label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => { triggerHaptic(8); setTab('more'); }}
          className={`key-press-fx flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
            tab === 'more' || tab === 'drafts' || tab === 'vakar' || tab === 'kharch' || tab === 'customers' || tab === 'report'
              ? 'text-[var(--ios-blue)]'
              : 'text-[var(--ios-label-2)]'
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          <span className="truncate">વધુ</span>
        </button>
      </nav>

      {/* Dealer Ledger Modal */}
      {selectedDealerKey && (() => {
        const dealer = dealerRows.find((d) => d.key === selectedDealerKey);
        if (!dealer) return null;
        const dealerBills = bills.filter((b) => normalizePartyKey(b.dealerName) === selectedDealerKey);
        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4" onClick={() => setSelectedDealerKey(null)}>
            <div className="ios-card flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl md:max-w-2xl md:rounded-3xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-[var(--ios-separator)] px-4 py-3">
                <div>
                  <h3 className="font-bold text-[var(--ios-label)]">{dealer.name}</h3>
                  <p className="text-xs text-[var(--ios-label-2)]">{dealer.phone || 'મોબાઈલ નથી'} • {dealerBills.length} બિલ</p>
                </div>
                <button type="button" onClick={() => setSelectedDealerKey(null)} className="rounded-full bg-[var(--ios-fill)] px-3 py-1 text-xs font-bold text-[var(--ios-label)]">બંધ</button>
              </div>
              <div className="grid grid-cols-3 gap-2 border-b border-[var(--ios-separator)] p-3 text-center text-xs tabular-nums">
                <div className="rounded-xl bg-[var(--ios-amber-bg)] py-1.5"><p className="text-[10px] text-[var(--ios-amber)]">કુલ ખરીદી</p><p className="font-bold text-[var(--ios-amber)]">{formatRupee(dealer.buy)}</p></div>
                <div className="rounded-xl bg-[var(--ios-blue-bg)] py-1.5"><p className="text-[10px] text-[var(--ios-blue)]">કુલ વેચાણ</p><p className="font-bold text-[var(--ios-blue)]">{formatRupee(dealer.sell)}</p></div>
                <div className={`rounded-xl py-1.5 ${dealer.margin >= 0 ? 'bg-[var(--ios-green-bg)]' : 'bg-[var(--ios-red-bg)]'}`}><p className={`text-[10px] ${dealer.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>{dealer.margin >= 0 ? 'નફો' : 'ખોટ'}</p><p className={`font-bold ${dealer.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>{dealer.margin >= 0 ? '+' : ''}{formatRupee(dealer.margin)}</p></div>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {dealerBills.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[var(--ios-label-2)]">આ વેપારીનું કોઈ બિલ નથી.</p>
                ) : dealerBills.map((b) => (
                  <div key={b.id} className="rounded-xl border border-[var(--ios-separator)] bg-[var(--ios-surface-2)] p-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--ios-label)]">{formatGujDate(b.date)} {b.billNumber ? `• #${b.billNumber}` : ''}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-[var(--ios-amber-bg)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--ios-amber)]">ખ {formatRupee(b.totalBuying)}</span>
                        <button type="button" onClick={() => { setSelectedDealerKey(null); setEditingBill(b); setResumeDraft(null); setBillSheetOpen(true); }} className="rounded-full bg-[var(--ios-fill)] p-1.5 text-[var(--ios-label)]" aria-label="સુધારો"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={async () => { if (confirm('આ બિલ Trash માં મોકલવું છે?')) { await moveBillToTrash(b); showToast('બિલ Trash માં મોકલ્યું'); } }} className="rounded-full bg-[var(--ios-red-bg)] p-1.5 text-[var(--ios-red)]" aria-label="કાઢી નાખો"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--ios-label-2)]">{b.items.map((it) => `${it.name} (${it.qtyText || it.qty})`).join(', ')}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--ios-separator)] p-3 space-y-2">
                {dealer.due > 0 && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const amt = round2(parseFloat(dealerPayAmt) || 0);
                      if (amt <= 0) return;
                      let rem = amt;
                      for (const b of dealerBills) {
                        if (rem <= 0) break;
                        if (b.dueAmount <= 0) continue;
                        const take = Math.min(rem, b.dueAmount);
                        await db.bills.update(b.id, {
                          paidAmount: round2(b.paidAmount + take),
                          dueAmount: round2(b.dueAmount - take),
                        });
                        rem = round2(rem - take);
                      }
                      await db.vakarEntries.add({
                        id: `dvak_${Date.now()}`,
                        date: new Date().toISOString().slice(0, 10),
                        type: 'out',
                        mode: dealerPayMode,
                        label: `વેપારી ચુકવણી: ${dealer.name}`,
                        amount: amt,
                      });
                      setDealerPayAmt('');
                      showToast(`ચુકવણી નોંધાઈ: ${formatRupee(amt)}`);
                    }}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <input type="text" inputMode="decimal" value={dealerPayAmt} onChange={(e) => setDealerPayAmt(sanitizeDecimal(e.target.value))} placeholder="ચુકવેલ ₹" className="flex-1 rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-xs tabular-nums focus:outline-none" />
                    <select value={dealerPayMode} onChange={(e) => setDealerPayMode(e.target.value as 'Cash' | 'UPI')} className="rounded-xl bg-[var(--ios-fill)] px-2.5 py-2 text-xs">
                      <option value="Cash">રોકડ</option>
                      <option value="UPI">UPI</option>
                    </select>
                    <button type="submit" className="rounded-xl bg-[var(--ios-green-bg)] px-3 py-2 text-xs font-bold text-[var(--ios-green)]">ચુકવણી જમા</button>
                  </form>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDealerKey(null);
                    setEditingBill(null);
                    setResumeDraft({
                      id: `draft_${Date.now()}`,
                      billNumber: '',
                      date: new Date().toISOString().slice(0, 10),
                      paymentMode: 'Udhar',
                      dealerName: dealer.name,
                      dealerPhone: dealer.phone,
                      paidNow: '0',
                      remarks: '',
                      items: [],
                      savedAt: new Date().toISOString(),
                    });
                    setBillSheetOpen(true);
                  }}
                  className="w-full rounded-xl bg-[var(--ios-blue)] py-2.5 text-sm font-bold text-white"
                >
                  + આ વેપારીનું નવું બિલ
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Dealer Modal */}
      {editingDealer && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-4" onClick={() => setEditingDealer(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanName = editingDealer.name.trim();
              if (!cleanName) return;
              const obj: Dealer = {
                id: editingDealer.id.startsWith('temp_') ? `dealer_${Date.now()}` : editingDealer.id,
                key: normalizePartyKey(cleanName),
                name: cleanName,
                phone: editingDealer.phone.trim(),
                notes: editingDealer.notes.trim(),
                createdAt: new Date().toISOString(),
              };
              await db.dealers.put(obj);
              setEditingDealer(null);
              showToast('વેપારી અપડેટ થયા!');
            }}
            className="ios-card w-full max-w-md space-y-3 rounded-t-3xl p-4 md:rounded-3xl"
          >
            <h3 className="font-bold text-[var(--ios-label)]">વેપારી સુધારો</h3>
            <input type="text" required value={editingDealer.name} onChange={(e) => setEditingDealer({ ...editingDealer, name: e.target.value })} placeholder="વેપારીનું નામ *" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm text-[var(--ios-label)]" />
            <input type="tel" inputMode="tel" value={editingDealer.phone} onChange={(e) => setEditingDealer({ ...editingDealer, phone: e.target.value.replace(/[^0-9]/g, '') })} placeholder="મોબાઈલ" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm tabular-nums text-[var(--ios-label)]" />
            <input type="text" value={editingDealer.notes} onChange={(e) => setEditingDealer({ ...editingDealer, notes: e.target.value })} placeholder="નોંધ" className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm text-[var(--ios-label)]" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditingDealer(null)} className="flex-1 rounded-xl bg-[var(--ios-fill)] py-2 text-sm font-semibold text-[var(--ios-label)]">રદ કરો</button>
              <button type="submit" className="flex-1 rounded-xl bg-[var(--ios-blue)] py-2 text-sm font-bold text-white">સેવ કરો</button>
            </div>
          </form>
        </div>
      )}

      {/* Bill Entry / Edit Sheet */}
      <BillSheet
        open={billSheetOpen}
        cv2Mode={cv2Mode}
        editingBill={editingBill}
        initialDraft={resumeDraft}
        masterItems={masterItems}
        dealers={dealers}
        customers={customers}
        onClose={() => { setBillSheetOpen(false); setEditingBill(null); setResumeDraft(null); }}
        onSaved={(msg) => {
          showToast(msg);
          void silentPushCloudSync();
        }}
        onError={showError}
      />

      <SecurityAndToolsModal
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        bills={bills}
        masterItems={masterItems}
        customers={customers}
        dudhEntries={dudhEntries}
        trash={trash}
        auditLogs={auditLogs}
        onToast={showToast}
      />

      {toast && (
        <div
          className={`fixed bottom-20 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-xl md:bottom-6 ${
            toast.kind === 'error' ? 'bg-[#d70015]' : 'bg-[#1c1c1e]'
          }`}
        >
          {toast.kind === 'error' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      <GlobalGujTranslit />
    </div>
  );
};
export default App;
