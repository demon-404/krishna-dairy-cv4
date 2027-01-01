import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ImagePlus,
  Mic,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Bill, BillItem, Customer, Dealer, DraftBill, MasterItem, PaymentMode, QtyUnit } from '../types';
import { db, ensureDealerFromBill, todayISO } from '../db';
import {
  calcMarginPct,
  formatInputNum,
  formatRupee,
  getEngToGujSuggestions,
  parseQtyToBase,
  parseStrictNumber,
  qtyToBase,
  round2,
  safeEvalMath,
  sanitizeDecimal,
  sanitizeInt,
  smartMatchMasterItems,
  transliterateWord,
} from '../utils/gujarati';
import { startGujaratiVoice } from '../utils/voice';
import { compressImageFileToDataUrl, triggerErrorHaptic, triggerHaptic } from '../utils/photo';

interface Props {
  open: boolean;
  cv2Mode?: boolean;
  editingBill: Bill | null;
  initialDraft: DraftBill | null;
  masterItems: MasterItem[];
  dealers: Dealer[];
  customers: Customer[];
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}

interface RowRawInputs {
  qtyNum: string;
  buyRate: string;
  buyTotal: string;
  sellRate: string;
  sellTotal: string;
}

const QTY_UNITS: QtyUnit[] = ['kg', 'g', 'L', 'ml', 'pcs'];

function makeEmptyItem(): BillItem {
  return {
    id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    qtyText: '',
    qty: 0,
    qtyUnit: 'kg',
    buyRate: 0,
    buyTotal: 0,
    sellRate: 0,
    sellTotal: 0,
    margin: 0,
    autoBuyMode: false,
    unit: 'kg',
  };
}

function itemToRaw(it: BillItem): RowRawInputs {
  const parsed = it.qtyText ? parseQtyToBase(it.qtyText) : null;
  const qtyNum = parsed && parsed.num > 0 ? String(parsed.num) : (it.qty > 0 ? formatInputNum(it.qty) : '');
  return {
    qtyNum,
    buyRate: formatInputNum(it.buyRate),
    buyTotal: formatInputNum(it.buyTotal),
    sellRate: formatInputNum(it.sellRate),
    sellTotal: formatInputNum(it.sellTotal),
  };
}

export const BillSheet: React.FC<Props> = ({
  open,
  cv2Mode = false,
  editingBill,
  initialDraft,
  masterItems,
  dealers,
  customers,
  onClose,
  onSaved,
  onError,
}) => {
  const [sessionDraftId, setSessionDraftId] = useState<string>(() =>
    initialDraft?.id ?? `draft_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
  );
  const [date, setDate] = useState(editingBill?.date ?? initialDraft?.date ?? todayISO());
  const [billNumber, setBillNumber] = useState(editingBill?.billNumber ?? initialDraft?.billNumber ?? '');
  const [dealerName, setDealerName] = useState(editingBill?.dealerName ?? initialDraft?.dealerName ?? '');
  const [dealerPhone, setDealerPhone] = useState(editingBill?.dealerPhone ?? initialDraft?.dealerPhone ?? '');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    editingBill?.paymentMode ?? initialDraft?.paymentMode ?? 'Cash'
  );
  const [paidNow, setPaidNow] = useState(
    editingBill ? formatInputNum(editingBill.paidAmount) : (initialDraft?.paidNow ?? '0')
  );
  const [remarks, setRemarks] = useState(editingBill?.remarks ?? initialDraft?.remarks ?? '');
  const [photoDataUrls, setPhotoDataUrls] = useState<string[]>(() => {
    if (editingBill?.photoDataUrls?.length) return editingBill.photoDataUrls;
    if (editingBill?.photoDataUrl) return [editingBill.photoDataUrl];
    if (initialDraft?.photoDataUrls?.length) return initialDraft.photoDataUrls;
    if (initialDraft?.photoDataUrl) return [initialDraft.photoDataUrl];
    return [];
  });
  const [photosOpen, setPhotosOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [collapsedRows, setCollapsedRows] = useState<Record<string, boolean>>({});
  const [justSaved, setJustSaved] = useState(false);
  const [items, setItems] = useState<BillItem[]>(() => {
    const src = editingBill?.items ?? initialDraft?.items;
    if (src && src.length > 0) return [...src, makeEmptyItem()];
    return [makeEmptyItem()];
  });
  const [rawMap, setRawMap] = useState<Record<string, RowRawInputs>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const [activeSuggestRow, setActiveSuggestRow] = useState<string | null>(null);
  const [partyPhoneticSugs, setPartyPhoneticSugs] = useState<string[]>([]);
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string>('');
  const [inBillSearch, setInBillSearch] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [voiceBillMode, setVoiceBillMode] = useState(false);
  const [voiceBillText, setVoiceBillText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rowRefs = useRef<Record<string, HTMLElement | null>>({});

  // Sync state when opening modal
  React.useEffect(() => {
    if (!open) return;
    setSessionDraftId(
      initialDraft?.id ?? `draft_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    );
    setDate(editingBill?.date ?? initialDraft?.date ?? todayISO());
    setBillNumber(editingBill?.billNumber ?? initialDraft?.billNumber ?? '');
    setDealerName(editingBill?.dealerName ?? initialDraft?.dealerName ?? '');
    setDealerPhone(editingBill?.dealerPhone ?? initialDraft?.dealerPhone ?? '');
    setPaymentMode(editingBill?.paymentMode ?? initialDraft?.paymentMode ?? 'Cash');
    setPaidNow(editingBill ? String(editingBill.paidAmount || 0) : (initialDraft?.paidNow ?? '0'));
    setRemarks(editingBill?.remarks ?? initialDraft?.remarks ?? '');
    const initPhotos = editingBill?.photoDataUrls?.length
      ? editingBill.photoDataUrls
      : editingBill?.photoDataUrl
        ? [editingBill.photoDataUrl]
        : initialDraft?.photoDataUrls?.length
          ? initialDraft.photoDataUrls
          : initialDraft?.photoDataUrl
            ? [initialDraft.photoDataUrl]
            : [];
    setPhotoDataUrls(initPhotos);
    const src = editingBill?.items ?? initialDraft?.items;
    const initItems = src && src.length > 0 ? [...src, makeEmptyItem()] : [makeEmptyItem()];
    setItems(initItems);
    const nextRaw: Record<string, RowRawInputs> = {};
    for (const it of initItems) nextRaw[it.id] = itemToRaw(it);
    setRawMap(nextRaw);
    setActiveSuggestRow(null);
    setFormError(null);
    setDraftSavedAt('');
  }, [open, editingBill, initialDraft]);

  // Auto-save unfinished draft (debounced 600ms) for new bills
  React.useEffect(() => {
    if (!open || editingBill) return;
    const cleanItems = items.filter((it) => it.name.trim() !== '' || it.buyTotal > 0 || it.sellTotal > 0);
    if (!dealerName.trim() && !billNumber.trim() && cleanItems.length === 0) return;
    const timer = window.setTimeout(() => {
      const draft: DraftBill = {
        id: sessionDraftId,
        billNumber,
        date,
        paymentMode,
        dealerName,
        dealerPhone,
        paidNow,
        remarks,
        photoDataUrl: photoDataUrls[0],
        photoDataUrls,
        items: cleanItems,
        savedAt: new Date().toISOString(),
      };
      void db.drafts.put(draft).then(() => {
        setDraftSavedAt(new Date().toLocaleTimeString('en-IN'));
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [open, editingBill, sessionDraftId, billNumber, date, paymentMode, dealerName, dealerPhone, paidNow, remarks, photoDataUrls, items]);

  // Strict totals calculation (Udhar uses BUY total, NOT sell!)
  const totals = useMemo(() => {
    const buy = round2(items.reduce((s, it) => s + (Number.isFinite(it.buyTotal) ? it.buyTotal : 0), 0));
    const sell = round2(items.reduce((s, it) => s + (Number.isFinite(it.sellTotal) ? it.sellTotal : 0), 0));
    const margin = round2(sell - buy);
    const marginPct = calcMarginPct(buy, sell);
    const rawPaid = Math.max(0, parseStrictNumber(paidNow) ?? 0);
    const paidNum = round2(Math.min(rawPaid, buy));
    const due = paymentMode === 'Udhar' ? round2(Math.max(0, buy - paidNum)) : 0;
    const hasLoss = items.some(
      (r) =>
        (r.buyRate > 0 && r.sellRate > 0 && r.sellRate < r.buyRate) ||
        (r.buyTotal > 0 && r.sellTotal > 0 && r.sellTotal < r.buyTotal)
    );
    return { buy, sell, margin, marginPct, paidNum, rawPaid, due, hasLoss };
  }, [items, paidNow, paymentMode]);

  if (!open) return null;

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError('');
  };

  const openLiveCamera = async () => {
    triggerHaptic(12);
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('લાઈવ કેમેરા સપોર્ટ નથી — ગેલેરી વાપરો.');
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError('કેમેરા પરવાનગી નથી મળી — નીચેથી ગેલેરી વાપરો.');
    }
  };

  const captureFromVideo = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    let width = v.videoWidth;
    let height = v.videoHeight;
    const maxDim = 1920;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const captured = canvas.toDataURL('image/jpeg', 0.85);
    setPhotoDataUrls((prev) => [...prev, captured]);
    setPhotosOpen(true);
    triggerHaptic(20);
    stopCamera();
    onSaved('ફોટો કેપ્ચર થયો!');
  };

  const findMasterMatch = (name: string): MasterItem | undefined => {
    const clean = name.trim().toLowerCase();
    if (!clean) return undefined;
    return masterItems.find((m) => m.name.trim().toLowerCase() === clean);
  };

  const getRaw = (row: BillItem): RowRawInputs => rawMap[row.id] ?? itemToRaw(row);

  const ensureTrailingBlank = (list: BillItem[]): BillItem[] => {
    if (list.length === 0 || list[list.length - 1].name.trim() !== '') {
      return [...list, makeEmptyItem()];
    }
    return list;
  };

  const setRowRaw = (rowId: string, patch: Partial<RowRawInputs>, fallback: BillItem) => {
    setRawMap((prev) => ({
      ...prev,
      [rowId]: { ...(prev[rowId] ?? itemToRaw(fallback)), ...patch },
    }));
  };

  /**
   * Strict 7-column bidirectional recalculation engine.
   * Ensures EVERY linked field updates immediately and accurately without floating drift.
   */
  const applyInterlink = (
    rowId: string,
    driver: 'name' | 'buyRate' | 'qty' | 'buyTotal' | 'sellRate' | 'sellTotal',
    patch: Partial<BillItem>,
    explicitRaw?: Partial<RowRawInputs>
  ) => {
    setItems((prev) => {
      const updated = prev.map((it) => {
        if (it.id !== rowId) return it;
        const next: BillItem = { ...it, ...patch };
        const q = next.qty > 0 ? next.qty : 0;

        if (driver === 'buyTotal') {
          next.autoBuyMode = true;
          next.buyRate = q > 0 ? round2(next.buyTotal / q) : 0;
        } else if (driver === 'buyRate') {
          next.autoBuyMode = false;
          next.buyTotal = q > 0 ? round2(next.buyRate * q) : 0;
        } else if (driver === 'qty') {
          if (next.autoBuyMode && next.buyTotal > 0) {
            next.buyRate = q > 0 ? round2(next.buyTotal / q) : 0;
          } else {
            next.buyTotal = q > 0 ? round2(next.buyRate * q) : 0;
          }
          next.sellTotal = q > 0 ? round2(next.sellRate * q) : 0;
        } else if (driver === 'sellRate') {
          next.sellTotal = q > 0 ? round2(next.sellRate * q) : 0;
        } else if (driver === 'sellTotal') {
          next.sellRate = q > 0 ? round2(next.sellTotal / q) : 0;
        } else if (driver === 'name') {
          next.buyTotal = q > 0 ? round2(next.buyRate * q) : 0;
          next.sellTotal = q > 0 ? round2(next.sellRate * q) : 0;
        }

        next.margin = round2(next.sellTotal - next.buyTotal);

        // Keep sibling raw input displays synchronized WITHOUT overwriting the active field being typed!
        setRawMap((rPrev) => {
          const cur = rPrev[rowId] ?? itemToRaw(next);
          const synced: RowRawInputs = { ...cur };
          if (driver !== 'qty') {
            synced.qtyNum = cur.qtyNum || (next.qty > 0 ? formatInputNum(next.qty) : '');
          }
          if (driver !== 'buyRate') synced.buyRate = formatInputNum(next.buyRate);
          if (driver !== 'buyTotal') synced.buyTotal = formatInputNum(next.buyTotal);
          if (driver !== 'sellRate') synced.sellRate = formatInputNum(next.sellRate);
          if (driver !== 'sellTotal') synced.sellTotal = formatInputNum(next.sellTotal);
          if (explicitRaw) Object.assign(synced, explicitRaw);
          return { ...rPrev, [rowId]: synced };
        });

        return next;
      });
      return ensureTrailingBlank(updated);
    });
  };

  const selectMasterForRow = (row: BillItem, m: MasterItem) => {
    triggerHaptic(14);
    const existingQty = row.qty > 0 ? row.qty : 1;
    const unit: QtyUnit = m.baseUnit;
    const qtyNumStr = row.qty > 0 ? (getRaw(row).qtyNum || String(row.qty)) : '1';
    const buyTotal = round2(m.buyRate * existingQty);
    const sellTotal = round2(m.sellRate * existingQty);

    applyInterlink(
      row.id,
      'name',
      {
        name: m.name,
        unit: m.baseUnit,
        qtyUnit: unit,
        qty: existingQty,
        qtyText: `${qtyNumStr}${unit}`,
        buyRate: m.buyRate,
        sellRate: m.sellRate,
        buyTotal,
        sellTotal,
        autoBuyMode: false,
      },
      {
        qtyNum: qtyNumStr,
        buyRate: formatInputNum(m.buyRate),
        buyTotal: formatInputNum(buyTotal),
        sellRate: formatInputNum(m.sellRate),
        sellTotal: formatInputNum(sellTotal),
      }
    );
    setActiveSuggestRow(null);
    setTimeout(() => rowRefs.current[`${row.id}_qty`]?.focus(), 20);
  };

  const handleQtyNumChange = (row: BillItem, rawStr: string) => {
    const clean = sanitizeDecimal(rawStr);
    const num = parseStrictNumber(clean) ?? 0;
    const unit: QtyUnit = row.qtyUnit ?? (row.unit === 'L' ? 'L' : row.unit === 'pcs' ? 'pcs' : row.unit === 'pack' ? 'pack' : 'kg');
    const baseQty = qtyToBase(num, unit);
    setRowRaw(row.id, { qtyNum: clean }, row);
    applyInterlink(row.id, 'qty', { qty: baseQty, qtyUnit: unit, qtyText: clean ? `${clean}${unit}` : '' }, { qtyNum: clean });
  };

  const handleQtyUnitChange = (row: BillItem, nextUnit: QtyUnit) => {
    triggerHaptic(10);
    const raw = getRaw(row);
    const num = parseStrictNumber(raw.qtyNum) ?? (row.qty > 0 ? row.qty : 0);
    const baseQty = qtyToBase(num, nextUnit);
    const baseUnitLabel = nextUnit === 'g' ? 'kg' : nextUnit === 'ml' ? 'L' : nextUnit;
    applyInterlink(
      row.id,
      'qty',
      { qty: baseQty, qtyUnit: nextUnit, unit: baseUnitLabel, qtyText: num > 0 ? `${num}${nextUnit}` : '' },
      { qtyNum: raw.qtyNum }
    );
  };

  const moveRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    triggerHaptic(10);
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleAddRowToMaster = async (row: BillItem) => {
    const clean = row.name.trim();
    if (!clean || findMasterMatch(clean)) return;
    try {
      const baseUnit: MasterItem['baseUnit'] =
        row.unit === 'L' ? 'L' : row.unit === 'pcs' ? 'pcs' : row.unit === 'pack' ? 'pack' : 'kg';
      const item: MasterItem = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: clean,
        parentGroup: 'અન્ય',
        baseUnit,
        buyRate: round2(row.buyRate),
        sellRate: round2(row.sellRate),
        stockQty: 0,
        lowStockThreshold: 2,
        updatedAt: new Date().toISOString(),
      };
      await db.masterItems.put(item);
      triggerHaptic(16);
      onSaved(`માસ્ટરમાં ઉમેરાયું: ${clean}`);
    } catch {
      triggerErrorHaptic();
      onError('માસ્ટરમાં ઉમેરતી વખતે ભૂલ આવી.');
    }
  };

  const handleUpdateMasterRate = async (m: MasterItem, newBuyRate: number) => {
    try {
      await db.masterItems.update(m.id, {
        buyRate: round2(newBuyRate),
        updatedAt: new Date().toISOString(),
      });
      triggerHaptic(16);
      onSaved(`માસ્ટર અપડેટ: ${m.name} (₹${round2(newBuyRate)})`);
    } catch {
      triggerErrorHaptic();
      onError('માસ્ટર ભાવ અપડેટ થઈ શક્યો નહીં.');
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    try {
      const compressed = await Promise.all(files.map((f) => compressImageFileToDataUrl(f, 1920, 0.85)));
      setPhotoDataUrls((prev) => [...prev, ...compressed]);
      setPhotosOpen(true);
      triggerHaptic(15);
      onSaved(`${compressed.length} ફોટો જોડાયો!`);
    } catch {
      triggerErrorHaptic();
      onError('ફોટો લોડ થઈ શક્યો નહીં.');
    } finally {
      e.target.value = '';
    }
  };

  const parseVoiceSentenceToBill = (raw: string) => {
    const clean = raw.trim();
    if (!clean) {
      triggerErrorHaptic();
      onError('પહેલાં બોલો અથવા લખો.');
      return;
    }
    const matches: BillItem[] = [];
    const rx = /([^\d,]+?)\s+(\d+(?:\.\d+)?)\s*(kg|kilo|કિલો|g|gm|ગ્રામ|l|liter|લીટર|લિટર|ml|મિલી|pcs|નંગ)?/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(clean)) !== null) {
      const nameToken = m[1].trim();
      const qtyRaw = `${m[2]}${m[3] || 'kg'}`;
      if (!nameToken) continue;
      const hit = smartMatchMasterItems(nameToken, masterItems)[0];
      const parsed = parseQtyToBase(qtyRaw);
      const q = parsed.qty > 0 ? parsed.qty : 1;
      const buyRate = hit?.buyRate ?? 0;
      const sellRate = hit?.sellRate ?? 0;
      const buyTotal = round2(buyRate * q);
      const sellTotal = round2(sellRate * q);
      matches.push({
        id: `vb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: hit?.name ?? nameToken,
        qtyText: parsed.label || qtyRaw,
        qty: q,
        qtyUnit: parsed.unit,
        buyRate,
        buyTotal,
        sellRate,
        sellTotal,
        margin: round2(sellTotal - buyTotal),
        autoBuyMode: false,
        unit: hit?.baseUnit ?? 'kg',
      });
    }
    if (!matches.length) {
      triggerErrorHaptic();
      onError('વસ્તુ ઓળખાઈ નહીં — દા.ત. "મગ 2 કિલો ખાંડ 500 ગ્રામ"');
      return;
    }
    setItems((prev) => ensureTrailingBlank([...prev.filter((x) => x.name.trim() !== ''), ...matches]));
    setRawMap((prev) => {
      const next = { ...prev };
      for (const it of matches) next[it.id] = itemToRaw(it);
      return next;
    });
    setVoiceBillText('');
    triggerHaptic(20);
    onSaved(`${matches.length} વસ્તુ બિલમાં ઉમેરાઈ!`);
  };

  const handleSaveDraft = async () => {
    const cleanItems = items.filter((it) => it.name.trim() !== '' || it.buyTotal > 0 || it.sellTotal > 0);
    if (!dealerName.trim() && !billNumber.trim() && cleanItems.length === 0) {
      const msg = 'ડ્રાફ્ટ માટે નામ, બિલ નંબર અથવા 1 વસ્તુ લખો.';
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
      return;
    }
    try {
      const draft: DraftBill = {
        id: sessionDraftId,
        billNumber: billNumber.trim(),
        date,
        paymentMode,
        dealerName: dealerName.trim(),
        dealerPhone: dealerPhone.trim(),
        paidNow,
        remarks: remarks.trim(),
        photoDataUrl: photoDataUrls[0],
        photoDataUrls,
        items: cleanItems,
        savedAt: new Date().toISOString(),
      };
      await db.drafts.put(draft);
      setFormError(null);
      triggerHaptic(16);
      onSaved('અધૂરું બિલ ડ્રાફ્ટ્સ સેક્શનમાં સેવ થયું!');
      onClose();
    } catch {
      triggerErrorHaptic();
      onError('ડ્રાફ્ટ સેવ કરવામાં ભૂલ આવી!');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = dealerName.trim();
    if (!cleanName) {
      const msg = 'ભૂલ: ગ્રાહક / વેપારીનું નામ ફરજિયાત છે!';
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
      return;
    }

    const cleanItems = items.filter((it) => it.name.trim() !== '');
    if (cleanItems.length === 0) {
      const msg = 'ભૂલ: ઓછામાં ઓછી 1 વસ્તુ ઉમેરો!';
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
      return;
    }

    const invalidRow = cleanItems.find((it) => it.qty <= 0 && it.buyTotal <= 0 && it.sellTotal <= 0);
    if (invalidRow) {
      const msg = `ભૂલ: "${invalidRow.name}" નું વજન અથવા રકમ 0 કરતાં વધુ નાખો!`;
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
      return;
    }

    if (paymentMode === 'Udhar' && totals.rawPaid > totals.buy) {
      const msg = `ભૂલ: અત્યારે જમા રકમ કુલ ખરીદી (${formatRupee(totals.buy)}) કરતાં વધુ ન હોઈ શકે!`;
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
      return;
    }

    try {
      const now = new Date().toISOString();
      const bill: Bill = {
        id: editingBill?.id ?? `bill_${Date.now()}`,
        billNumber: billNumber.trim(),
        date,
        billType: editingBill?.billType ?? 'sale',
        paymentMode,
        dealerName: cleanName,
        dealerPhone: dealerPhone.trim(),
        paidAmount: paymentMode === 'Udhar' ? totals.paidNum : totals.buy,
        dueAmount: totals.due,
        remarks: remarks.trim(),
        photoDataUrl: photoDataUrls[0],
        photoDataUrls,
        items: cleanItems.map((it) => ({
          ...it,
          buyTotal: round2(it.buyTotal),
          sellTotal: round2(it.sellTotal),
          buyRate: round2(it.buyRate),
          sellRate: round2(it.sellRate),
          margin: round2(it.sellTotal - it.buyTotal),
        })),
        totalBuying: totals.buy,
        totalSelling: totals.sell,
        totalMargin: totals.margin,
        createdAt: editingBill?.createdAt ?? now,
        updatedAt: now,
      };

      await db.bills.put(bill);
      await ensureDealerFromBill(cleanName, dealerPhone);
      if (!editingBill) {
        await db.drafts.delete(sessionDraftId);
      }
      setJustSaved(true);
      triggerHaptic(22);
      onSaved(editingBill ? 'બિલ અપડેટ થયું!' : 'બિલ સફળતાપૂર્વક સેવ થયું!');
      setTimeout(() => {
        setJustSaved(false);
        onClose();
      }, 650);
    } catch (err) {
      const msg = `બિલ સેવ ન થયું! (${err instanceof Error ? err.message : 'Database Error'})`;
      setFormError(msg);
      triggerErrorHaptic();
      onError(msg);
    }
  };

  const handleVoiceFor = (onText: (t: string) => void) => {
    triggerHaptic(12);
    setVoiceListening(true);
    const stop = startGujaratiVoice({
      onFinal: onText,
      onError: (msg) => {
        triggerErrorHaptic();
        onError(msg);
      },
      onEnd: () => setVoiceListening(false),
    });
    if (!stop) setVoiceListening(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] md:items-center md:p-3">
      <div className="ios-sheet-anim flex max-h-[96dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[var(--ios-bg)] md:max-w-[1100px] md:rounded-3xl ios-shadow">
        {/* Header */}
        <div className="ios-glass flex items-center justify-between border-b border-[var(--ios-separator)] px-4 py-2.5">
          <div>
            <h2 className="text-base font-bold text-[var(--ios-label)] sm:text-lg">
              {editingBill ? 'બિલ સુધારો' : '+ નવું બિલ દાખલ કરો'}
            </h2>
            <p className="text-[11px] text-[var(--ios-label-2)]">
              Enter થી આગળ • બધા ખાના Auto-Interlinked છે
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { triggerHaptic(10); setVoiceBillMode((v) => !v); }}
              className={`key-press-fx flex h-9 w-9 items-center justify-center rounded-full ${
                voiceBillMode ? 'bg-[var(--ios-blue)] text-white' : 'bg-[var(--ios-fill)] text-[var(--ios-label)]'
              }`}
              aria-label="વોઈસ-બિલ"
              title="વોઈસ-બિલ"
            >
              <Mic className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => { triggerHaptic(10); stopCamera(); onClose(); }}
              className="key-press-fx flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-label)]"
              aria-label="બંધ કરો"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {voiceBillMode && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ios-separator)] bg-[var(--ios-blue-bg)] px-3 py-2">
            <input
              type="text"
              value={voiceBillText}
              onChange={(e) => setVoiceBillText(e.target.value)}
              placeholder='બોલો કે લખો: "મગ 2 કિલો ખાંડ 500 ગ્રામ"'
              className="min-w-[180px] flex-1 rounded-xl bg-[var(--ios-surface)] px-3 py-1.5 text-xs text-[var(--ios-label)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleVoiceFor((t) => { setVoiceBillText(t); parseVoiceSentenceToBill(t); })}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--ios-blue)] px-3 py-1.5 text-xs font-bold text-white"
            >
              <Mic className="h-3.5 w-3.5" /> બોલો
            </button>
            <button
              type="button"
              onClick={() => parseVoiceSentenceToBill(voiceBillText)}
              className="rounded-xl bg-[var(--ios-surface)] px-3 py-1.5 text-xs font-bold text-[var(--ios-blue)]"
            >
              ભરો
            </button>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto px-2.5 py-2.5 md:px-4 md:py-3 space-y-2.5">
          {/* Red Validation Error Banner */}
          {formError && (
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--ios-red)]/50 bg-[var(--ios-red-bg)] px-3.5 py-2.5 text-xs font-bold text-[var(--ios-red)]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Compact 2-Row Bill Meta: Row1 = Date | Dealer, Row2 = Mobile | Bill No */}
          <div className="ios-card grid grid-cols-2 gap-2 p-2.5">
            <label className="space-y-0.5">
              <span className="text-[11px] font-semibold text-[var(--ios-label-2)]">તારીખ (Date) *</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-[var(--ios-fill)] px-2.5 py-1.5 text-sm text-[var(--ios-label)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
              />
            </label>

            <label className="relative space-y-0.5">
              <span className="text-[11px] font-semibold text-[var(--ios-label-2)]">વેપારી / ગ્રાહક *</span>
              <div className="flex items-center gap-1 rounded-xl bg-[var(--ios-fill)] px-2">
                <input
                  type="text"
                  required
                  data-no-global-translit="true"
                  enterKeyHint="next"
                  value={dealerName}
                  onFocus={() => setPartyDropdownOpen(true)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDealerName(v);
                    setFormError(null);
                    setPartyDropdownOpen(true);
                    const lastWord = v.split(/\s+/).pop() ?? '';
                    setPartyPhoneticSugs(getEngToGujSuggestions(lastWord));
                  }}
                  onBlur={() => setTimeout(() => { setPartyDropdownOpen(false); setPartyPhoneticSugs([]); }, 180)}
                  placeholder="રમેશભાઈ / કોટેશ્વર"
                  className="w-full bg-transparent py-1.5 text-sm text-[var(--ios-label)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleVoiceFor((t) => setDealerName(t))}
                  className="p-0.5 text-[var(--ios-blue)]"
                  aria-label="વોઈસ નામ"
                >
                  <Mic className="h-4 w-4" />
                </button>
              </div>
              {partyDropdownOpen && (() => {
                const q = dealerName.trim().toLowerCase();
                const qGuj = /^[a-z]+$/.test(q) ? transliterateWord(q).toLowerCase() : '';
                const matchParty = (name: string, phone: string) => {
                  if (!q) return true;
                  const low = name.toLowerCase();
                  return low.includes(q) || phone.includes(q) || (qGuj !== '' && low.includes(qGuj));
                };
                const dList = dealers
                  .filter((d) => matchParty(d.name, d.phone))
                  .map((d) => ({ id: d.id, name: d.name, phone: d.phone, tag: 'વેપારી' as const }));
                const cList = customers
                  .filter((c) => matchParty(c.name, c.phone))
                  .filter((c) => !dList.some((d) => d.name.toLowerCase() === c.name.toLowerCase()))
                  .map((c) => ({ id: c.id, name: c.name, phone: c.phone, tag: 'ગ્રાહક' as const }));
                const combined = [...dList, ...cList].slice(0, 8);
                if (!combined.length && !partyPhoneticSugs.length) return null;
                return (
                  /* Opens below the header-top input so header never clips it */
                  <div className="ios-card ios-shadow absolute left-0 right-0 top-[calc(100%+4px)] z-[70] max-h-48 overflow-y-auto p-1.5 space-y-1">
                    {partyPhoneticSugs.length > 0 && (
                      <div className="flex flex-wrap gap-1 border-b border-[var(--ios-separator)] pb-1">
                        {partyPhoneticSugs.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              triggerHaptic(8);
                              const parts = dealerName.trimEnd().split(/\s+/);
                              parts[parts.length - 1] = s;
                              setDealerName(parts.join(' ') + ' ');
                              setPartyPhoneticSugs([]);
                            }}
                            className="rounded-lg bg-[var(--ios-blue-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ios-blue)]"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                    {combined.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          triggerHaptic(10);
                          setDealerName(p.name);
                          if (p.phone) setDealerPhone(p.phone);
                          setPartyDropdownOpen(false);
                          setPartyPhoneticSugs([]);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-[var(--ios-blue-bg)]"
                      >
                        <div className="truncate">
                          <span className="text-xs font-bold text-[var(--ios-label)]">{p.name}</span>
                          {p.phone && <span className="ml-1.5 text-[10px] tabular-nums text-[var(--ios-label-2)]">{p.phone}</span>}
                        </div>
                        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${p.tag === 'વેપારી' ? 'bg-[var(--ios-blue-bg)] text-[var(--ios-blue)]' : 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]'}`}>
                          {p.tag}
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </label>

            <label className="space-y-0.5">
              <span className="text-[11px] font-semibold text-[var(--ios-label-2)]">મોબાઈલ નંબર</span>
              <input
                type="tel"
                inputMode="tel"
                enterKeyHint="next"
                value={dealerPhone}
                onChange={(e) => setDealerPhone(sanitizeInt(e.target.value))}
                placeholder="98790XXXXX"
                className="w-full rounded-xl bg-[var(--ios-fill)] px-2.5 py-1.5 text-sm tabular-nums text-[var(--ios-label)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
              />
            </label>

            <label className="space-y-0.5">
              <span className="text-[11px] font-semibold text-[var(--ios-label-2)]">બિલ નંબર</span>
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="next"
                value={billNumber}
                onChange={(e) => setBillNumber(sanitizeInt(e.target.value))}
                placeholder="દા.ત. 61262"
                className="w-full rounded-xl bg-[var(--ios-fill)] px-2.5 py-1.5 text-sm tabular-nums text-[var(--ios-label)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
              />
            </label>
          </div>

          {/* Items Section (CV2-MobileFirst Tabular Interlinked Layout) */}
          <div className="ios-card overflow-visible">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ios-separator)] px-3 py-2">
              <span className="text-xs font-bold text-[var(--ios-label)] sm:text-sm">
                વસ્તુઓની યાદી
              </span>
              <button
                type="button"
                onClick={() => { triggerHaptic(10); setItems((prev) => [...prev, makeEmptyItem()]); }}
                className="key-press-fx inline-flex items-center gap-1 rounded-full bg-[var(--ios-green-bg)] px-2.5 py-1 text-xs font-bold text-[var(--ios-green)]"
              >
                <Plus className="h-3.5 w-3.5" /> વસ્તુ ઉમેરો
              </button>
            </div>

            {/* In-bill search bar matching CV2 screenshot */}
            <div className="border-b border-[var(--ios-separator)] px-3 py-2">
              <div className="flex items-center gap-2 rounded-xl border border-[var(--ios-blue)]/35 bg-[var(--ios-surface)] px-2.5 py-1.5">
                <Search className="h-4 w-4 shrink-0 text-[var(--ios-blue)]" />
                <input
                  type="search"
                  value={inBillSearch}
                  onChange={(e) => setInBillSearch(e.target.value)}
                  placeholder="બિલમાં વસ્તુ શોધો... (દા.ત. mag / ખાંડ / oil)"
                  className="w-full bg-transparent text-xs text-[var(--ios-label)] focus:outline-none sm:text-sm"
                />
                {inBillSearch && (
                  <button type="button" onClick={() => setInBillSearch('')} className="text-xs text-[var(--ios-label-2)]">✕</button>
                )}
              </div>
            </div>

            {cv2Mode ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--ios-separator)] bg-[var(--ios-surface-2)] text-[11px] font-bold text-[var(--ios-label-2)]">
                      <th className="w-10 px-2 py-2 text-center">ક્રમ</th>
                      <th className="min-w-[160px] px-2 py-2">1. Name / વસ્તુનામ</th>
                      <th className="w-[110px] px-2 py-2">2. Padtar / Kharid</th>
                      <th className="w-[95px] px-2 py-2">3. Vajan</th>
                      <th className="w-[105px] px-2 py-2 text-[var(--ios-amber)]">4. Kul Kharidi</th>
                      <th className="w-[95px] px-2 py-2">વેચાણ ભાવ (₹)</th>
                      <th className="w-[105px] px-2 py-2 text-[var(--ios-blue)]">5. Vechaan</th>
                      <th className="w-[95px] px-2 py-2 text-right">નફો / એલર્ટ</th>
                      <th className="w-8 px-1 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ios-separator)]">
                    {items.map((row, idx) => {
                      const raw = getRaw(row);
                      const mMatch = findMasterMatch(row.name);
                      const rateMismatch = Boolean(mMatch && row.buyRate > 0 && Math.abs(mMatch.buyRate - row.buyRate) >= 0.01);
                      const rateMatched = Boolean(mMatch && row.buyRate > 0 && Math.abs(mMatch.buyRate - row.buyRate) < 0.01);
                      return (
                        <tr key={row.id} className="align-top">
                          <td className="px-1.5 py-2 text-center font-bold text-[var(--ios-blue)]">{idx + 1}</td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              data-no-global-translit="true"
                              value={row.name}
                              onFocus={() => setActiveSuggestRow(row.id)}
                              onBlur={() => setTimeout(() => setActiveSuggestRow((cur) => cur === row.id ? null : cur), 180)}
                              onChange={(e) => applyInterlink(row.id, 'name', { name: e.target.value })}
                              placeholder="2-3 અક્ષર: mag / ખાંડ"
                              className="w-full rounded-lg border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-2 py-1 text-xs font-semibold"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={raw.buyRate}
                              onChange={(e) => {
                                const clean = sanitizeDecimal(e.target.value);
                                setRowRaw(row.id, { buyRate: clean }, row);
                                applyInterlink(row.id, 'buyRate', { buyRate: parseStrictNumber(clean) ?? 0 }, { buyRate: clean });
                              }}
                              placeholder="Auto ÷"
                              className={`w-full rounded-lg border px-2 py-1 text-xs font-bold tabular-nums ${rateMismatch ? 'border-[var(--ios-red)] text-[var(--ios-red)]' : rateMatched ? 'border-[var(--ios-green)] text-[var(--ios-green)]' : 'border-[var(--ios-separator)]'}`}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={raw.qtyNum}
                              onChange={(e) => handleQtyNumChange(row, e.target.value)}
                              placeholder="0"
                              className="w-full rounded-lg border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-2 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={raw.buyTotal}
                              onChange={(e) => {
                                const cleanExpr = e.target.value.replace(/[^0-9.+\-*/()]/g, '');
                                setRowRaw(row.id, { buyTotal: cleanExpr }, row);
                                if (/^[0-9]+(\.[0-9]*)?$/.test(cleanExpr)) {
                                  applyInterlink(row.id, 'buyTotal', { buyTotal: parseStrictNumber(cleanExpr) ?? 0 }, { buyTotal: cleanExpr });
                                }
                              }}
                              placeholder="0"
                              className="w-full rounded-lg border border-[var(--ios-amber)]/40 bg-[var(--ios-amber-bg)]/40 px-2 py-1 text-xs font-bold tabular-nums text-[var(--ios-amber)]"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={raw.sellRate}
                              onChange={(e) => {
                                const clean = sanitizeDecimal(e.target.value);
                                setRowRaw(row.id, { sellRate: clean }, row);
                                applyInterlink(row.id, 'sellRate', { sellRate: parseStrictNumber(clean) ?? 0 }, { sellRate: clean });
                              }}
                              placeholder="0"
                              className="w-full rounded-lg border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-2 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={raw.sellTotal}
                              onChange={(e) => {
                                const clean = sanitizeDecimal(e.target.value);
                                setRowRaw(row.id, { sellTotal: clean }, row);
                                applyInterlink(row.id, 'sellTotal', { sellTotal: parseStrictNumber(clean) ?? 0 }, { sellTotal: clean });
                              }}
                              placeholder="0"
                              className="w-full rounded-lg border border-[var(--ios-blue)]/40 bg-[var(--ios-blue-bg)]/40 px-2 py-1 text-xs font-bold tabular-nums text-[var(--ios-blue)]"
                            />
                          </td>
                          <td className={`px-2 py-2 text-right font-bold tabular-nums ${row.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                            {formatRupee(row.margin)}
                          </td>
                          <td className="px-1 py-2 text-center">
                            {items.length > 1 && (
                              <button type="button" onClick={() => setItems((prev) => prev.filter((x) => x.id !== row.id))} className="text-[var(--ios-red)]">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="divide-y divide-[var(--ios-separator)]">
              {items.map((row, idx) => {
                const raw = getRaw(row);
                const mMatch = findMasterMatch(row.name);
                const showAddMaster = row.name.trim() !== '' && !mMatch;
                const rateMismatch = Boolean(mMatch && row.buyRate > 0 && Math.abs(mMatch.buyRate - row.buyRate) >= 0.01);
                const rateMatched = Boolean(mMatch && row.buyRate > 0 && Math.abs(mMatch.buyRate - row.buyRate) < 0.01);
                const rowLoss =
                  (row.buyRate > 0 && row.sellRate > 0 && row.sellRate < row.buyRate) ||
                  (row.buyTotal > 0 && row.sellTotal > 0 && row.sellTotal < row.buyTotal);
                const rowPct = calcMarginPct(row.buyTotal, row.sellTotal);
                const matches = activeSuggestRow === row.id && row.name.trim().length >= 2
                  ? smartMatchMasterItems(row.name, masterItems)
                  : [];
                const isSearchHit = inBillSearch.trim() !== '' && row.name.toLowerCase().includes(inBillSearch.trim().toLowerCase());
                const lastWord = row.name.split(/\s+/).pop() ?? '';
                const gujChips = activeSuggestRow === row.id && row.name.trim().length >= 2
                  ? getEngToGujSuggestions(lastWord)
                  : [];
                const isCollapsed = !!collapsedRows[row.id];

                if (isCollapsed && row.name.trim() !== '') {
                  return (
                    <div
                      key={row.id}
                      onClick={() => setCollapsedRows((p) => ({ ...p, [row.id]: false }))}
                      className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-2 hover:bg-[var(--ios-fill)]/50"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[10px] font-bold tabular-nums text-[var(--ios-label-2)]">
                          {idx + 1}
                        </span>
                        <span className="truncate text-xs font-bold text-[var(--ios-label)]">
                          {row.name}
                        </span>
                        {row.qtyText && (
                          <span className="shrink-0 text-[11px] text-[var(--ios-label-2)]">({row.qtyText})</span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold tabular-nums">
                        <span className="text-[var(--ios-amber)]">{formatRupee(row.buyTotal)}</span>
                        <span className="text-[var(--ios-blue)]">{formatRupee(row.sellTotal)}</span>
                        <span className={row.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}>
                          {row.margin >= 0 ? '+' : ''}{formatRupee(row.margin)}
                        </span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={row.id}
                    className={`p-2.5 space-y-2 transition ${
                      isSearchHit
                        ? 'bg-[var(--ios-blue-bg)]/60 ring-1 ring-inset ring-[var(--ios-blue)]/40'
                        : rowLoss
                          ? 'bg-[var(--ios-red-bg)]/35'
                          : showAddMaster
                            ? 'border-l-4 border-l-[var(--ios-amber)] bg-[var(--ios-amber-bg)]/20'
                            : ''
                    }`}
                  >
                    {/* Row 1: # + Item Name + Mic + Collapse + Delete */}
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => row.name.trim() && setCollapsedRows((p) => ({ ...p, [row.id]: true }))}
                        className="mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[11px] font-bold tabular-nums text-[var(--ios-label-2)]"
                        title="નાનું કરો (Minimize)"
                      >
                        {idx + 1}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className={`flex items-center gap-1 rounded-xl border px-2.5 bg-[var(--ios-surface)] ${
                          rateMismatch
                            ? 'border-[var(--ios-red)]/60'
                            : rateMatched
                              ? 'border-[var(--ios-green)]/60'
                              : 'border-[var(--ios-separator)]'
                        }`}>
                          <input
                            ref={(el) => { rowRefs.current[`${row.id}_name`] = el; }}
                            type="text"
                            data-no-global-translit="true"
                            enterKeyHint="next"
                            value={row.name}
                            onFocus={() => setActiveSuggestRow(row.id)}
                            onBlur={() => setTimeout(() => setActiveSuggestRow((cur) => cur === row.id ? null : cur), 180)}
                            onChange={(e) => {
                              setFormError(null);
                              applyInterlink(row.id, 'name', { name: e.target.value });
                              setActiveSuggestRow(row.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                setActiveSuggestRow(null);
                                rowRefs.current[`${row.id}_qty`]?.focus();
                              }
                            }}
                            placeholder="1. નામ (2-3 અક્ષર: mag / ખાંડ)"
                            className="w-full bg-transparent py-1.5 text-sm font-semibold text-[var(--ios-label)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleVoiceFor((t) => applyInterlink(row.id, 'name', { name: t }))}
                            className="p-1 text-[var(--ios-blue)]"
                            aria-label="વોઈસ વસ્તુ"
                          >
                            <Mic className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {mMatch && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                rateMismatch
                                  ? 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'
                                  : 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]'
                              }`}
                            >
                              માસ્ટર: ₹{round2(mMatch.buyRate)}
                            </span>
                          )}
                          {showAddMaster && (
                            <button
                              ref={(el) => { rowRefs.current[`${row.id}_addmaster`] = el; }}
                              type="button"
                              onClick={async () => {
                                await handleAddRowToMaster(row);
                                const nextRow = items[idx + 1];
                                if (nextRow) setTimeout(() => rowRefs.current[`${nextRow.id}_name`]?.focus(), 30);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const nextRow = items[idx + 1];
                                  if (nextRow) rowRefs.current[`${nextRow.id}_name`]?.focus();
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md border border-[var(--ios-red)]/60 bg-[var(--ios-red-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ios-red)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-red)]"
                            >
                              <Plus className="h-2.5 w-2.5" /> માસ્ટર
                            </button>
                          )}
                        </div>

                        {activeSuggestRow === row.id && row.name.trim().length >= 2 && (
                          <div className="ios-card ios-shadow mt-1.5 max-h-48 overflow-y-auto p-1.5 space-y-1">
                            {gujChips.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 border-b border-[var(--ios-separator)] pb-1">
                                {gujChips.map((g) => (
                                  <button
                                    key={g}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      triggerHaptic(8);
                                      const parts = row.name.trimEnd().split(/\s+/);
                                      parts[parts.length - 1] = g;
                                      applyInterlink(row.id, 'name', { name: parts.join(' ') + ' ' });
                                    }}
                                    className="key-press-fx rounded-lg bg-[var(--ios-blue-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ios-blue)]"
                                  >
                                    {g}
                                  </button>
                                ))}
                              </div>
                            )}
                            {matches.length === 0 ? (
                              <div className="px-2 py-1.5 text-[11px] text-[var(--ios-label-2)]">
                                માસ્ટરમાં નથી — &ldquo;+ માસ્ટર&rdquo; થી ઉમેરો
                              </div>
                            ) : (
                              matches.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    selectMasterForRow(row, m);
                                  }}
                                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-[var(--ios-blue-bg)]"
                                >
                                  <span className="font-bold text-[var(--ios-label)]">{m.name}</span>
                                  <span className="text-[10px] tabular-nums text-[var(--ios-label-2)]">
                                    ખ ₹{m.buyRate} | વ ₹{m.sellRate}/{m.baseUnit}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(10);
                            setItems((prev) => prev.filter((x) => x.id !== row.id));
                          }}
                          className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ios-red)] hover:bg-[var(--ios-red-bg)]"
                          aria-label="હટાવો"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Row 2: Compact 3-col + 2-col Interlinked Numeric Grid (NO horizontal scroll) */}
                    <div className="grid grid-cols-3 gap-1.5 pl-8 sm:grid-cols-5">
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">2. પડતર ભાવ</span>
                        <input
                          ref={(el) => { rowRefs.current[`${row.id}_buyRate`] = el; }}
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="next"
                          value={raw.buyRate}
                          onChange={(e) => {
                            const clean = sanitizeDecimal(e.target.value);
                            const num = parseStrictNumber(clean) ?? 0;
                            setRowRaw(row.id, { buyRate: clean }, row);
                            applyInterlink(row.id, 'buyRate', { buyRate: num }, { buyRate: clean });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              rowRefs.current[`${row.id}_buyTotal`]?.focus();
                            }
                          }}
                          placeholder="Auto ÷"
                          className={`w-full rounded-xl border px-2 py-1.5 text-sm font-bold tabular-nums focus:outline-none ${
                            rateMismatch
                              ? 'border-[var(--ios-red)] bg-[var(--ios-red-bg)]/40 text-[var(--ios-red)]'
                              : rateMatched
                                ? 'border-[var(--ios-green)] bg-[var(--ios-green-bg)]/35 text-[var(--ios-green)]'
                                : 'border-[var(--ios-separator)] bg-[var(--ios-surface)] text-[var(--ios-label)]'
                          }`}
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">3. વજન</span>
                        <input
                          ref={(el) => { rowRefs.current[`${row.id}_qty`] = el; }}
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="next"
                          value={raw.qtyNum}
                          onChange={(e) => handleQtyNumChange(row, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              rowRefs.current[`${row.id}_buyTotal`]?.focus();
                            }
                          }}
                          placeholder="0"
                          className="w-full rounded-xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-2 py-1.5 text-sm font-semibold tabular-nums text-[var(--ios-label)] transition focus:border-[var(--ios-blue)] focus:bg-[var(--ios-blue-bg)]/40 focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-[var(--ios-amber)]">4. કુલ ખરીદી</span>
                        <input
                          ref={(el) => { rowRefs.current[`${row.id}_buyTotal`] = el; }}
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="next"
                          value={raw.buyTotal}
                          onChange={(e) => {
                            const val = e.target.value;
                            const cleanExpr = val.replace(/[^0-9.+\-*/()]/g, '');
                            setRowRaw(row.id, { buyTotal: cleanExpr }, row);
                            const plain = /^[0-9]+(\.[0-9]*)?$/.test(cleanExpr);
                            if (plain) {
                              const num = parseStrictNumber(cleanExpr) ?? 0;
                              applyInterlink(row.id, 'buyTotal', { buyTotal: num }, { buyTotal: cleanExpr });
                            }
                          }}
                          onBlur={() => {
                            const res = safeEvalMath(raw.buyTotal);
                            if (res !== null) {
                              applyInterlink(row.id, 'buyTotal', { buyTotal: res }, { buyTotal: formatInputNum(res) });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const res = safeEvalMath(raw.buyTotal);
                              if (res !== null) {
                                applyInterlink(row.id, 'buyTotal', { buyTotal: res }, { buyTotal: formatInputNum(res) });
                              }
                              rowRefs.current[`${row.id}_sellRate`]?.focus();
                            }
                          }}
                          placeholder="0"
                          className="w-full rounded-xl border border-[var(--ios-amber)]/40 bg-[var(--ios-amber-bg)]/50 px-2 py-1.5 text-sm font-bold tabular-nums text-[var(--ios-amber)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-amber)]/40"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-[var(--ios-label-2)]">વેચાણ ભાવ</span>
                        <input
                          ref={(el) => { rowRefs.current[`${row.id}_sellRate`] = el; }}
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="next"
                          value={raw.sellRate}
                          onChange={(e) => {
                            const clean = sanitizeDecimal(e.target.value);
                            const num = parseStrictNumber(clean) ?? 0;
                            setRowRaw(row.id, { sellRate: clean }, row);
                            applyInterlink(row.id, 'sellRate', { sellRate: num }, { sellRate: clean });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              rowRefs.current[`${row.id}_sellTotal`]?.focus();
                            }
                          }}
                          placeholder="0"
                          className={`w-full rounded-xl border px-2 py-1.5 text-sm font-semibold tabular-nums focus:outline-none ${
                            rowLoss
                              ? 'border-[var(--ios-red)] bg-[var(--ios-red-bg)]/40 text-[var(--ios-red)]'
                              : 'border-[var(--ios-separator)] bg-[var(--ios-surface)] text-[var(--ios-label)]'
                          }`}
                        />
                      </label>

                      <label className="col-span-2 space-y-0.5 sm:col-span-1">
                        <span className="text-[10px] font-semibold text-[var(--ios-blue)]">5. કુલ વેચાણ</span>
                        <input
                          ref={(el) => { rowRefs.current[`${row.id}_sellTotal`] = el; }}
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="next"
                          value={raw.sellTotal}
                          onChange={(e) => {
                            const clean = sanitizeDecimal(e.target.value);
                            const num = parseStrictNumber(clean) ?? 0;
                            setRowRaw(row.id, { sellTotal: clean }, row);
                            applyInterlink(row.id, 'sellTotal', { sellTotal: num }, { sellTotal: clean });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (showAddMaster) {
                                rowRefs.current[`${row.id}_addmaster`]?.focus();
                                return;
                              }
                              const nextRow = items[idx + 1];
                              if (nextRow) rowRefs.current[`${nextRow.id}_name`]?.focus();
                            }
                          }}
                          placeholder="0"
                          className="w-full rounded-xl border border-[var(--ios-blue)]/40 bg-[var(--ios-blue-bg)]/50 px-2 py-1.5 text-sm font-bold tabular-nums text-[var(--ios-blue)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
                        />
                      </label>
                    </div>

                    {/* Row 3: Status Pills (Auto ÷ / Master Update / Profit + %) */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pl-8">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(10);
                            setItems((prev) =>
                              prev.map((it) =>
                                it.id === row.id ? { ...it, autoBuyMode: !it.autoBuyMode } : it
                              )
                            );
                          }}
                          className={`key-press-fx rounded px-2 py-0.5 text-[10px] font-bold transition ${
                            row.autoBuyMode
                              ? 'bg-[var(--ios-blue)] text-white'
                              : 'bg-[var(--ios-amber-bg)] text-[var(--ios-amber)]'
                          }`}
                        >
                          {row.autoBuyMode ? 'Auto ÷' : 'Manual'}
                        </button>
                        {rateMismatch && mMatch && (
                          <>
                            <span className="rounded bg-[var(--ios-red-bg)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--ios-red)]">
                              ! માસ્ટર: ₹{round2(mMatch.buyRate)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateMasterRate(mMatch, row.buyRate)}
                              className="rounded border border-[var(--ios-blue)]/50 bg-[var(--ios-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ios-blue)]"
                            >
                              માસ્ટર અપડેટ
                            </button>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 tabular-nums">
                        {rowLoss && (
                          <span className="rounded bg-[var(--ios-red)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            ખોટ!
                          </span>
                        )}
                        <span className={`text-xs font-bold ${row.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                          {row.margin >= 0 ? '+' : ''}{formatRupee(row.margin)}
                          {row.buyTotal > 0 ? ` (${rowPct >= 0 ? '+' : ''}${rowPct}%)` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {/* Loss Alert Banner */}
          {totals.hasLoss && (
            <div className="rounded-2xl border border-[var(--ios-red)]/50 bg-[var(--ios-red-bg)] px-3.5 py-2 text-xs font-bold text-[var(--ios-red)]">
              ⚠️ ખોટ એલર્ટ: આ બિલમાં વેચાણ ભાવ ખરીદ ભાવ કરતાં ઓછો છે!
            </div>
          )}

          {/* Totals Summary Card (with % right after કુલ ખરીદી) */}
          <div className="ios-card grid grid-cols-3 gap-2 p-3 text-center">
            <div>
              <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">કુલ ખરીદી રકમ</p>
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-base font-bold tabular-nums text-[var(--ios-amber)] sm:text-lg">
                  {formatRupee(totals.buy)}
                </span>
                {totals.buy > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      totals.marginPct >= 0
                        ? 'bg-[var(--ios-green-bg)] text-[var(--ios-green)]'
                        : 'bg-[var(--ios-red-bg)] text-[var(--ios-red)]'
                    }`}
                  >
                    {totals.marginPct >= 0 ? '+' : ''}{totals.marginPct}%
                  </span>
                )}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">કુલ વેચાણ રકમ</p>
              <p className="mt-0.5 text-base font-bold tabular-nums text-[var(--ios-blue)] sm:text-lg">
                {formatRupee(totals.sell)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[var(--ios-label-2)]">
                {totals.margin >= 0 ? 'અંદાજિત નફો' : 'ખોટ (Loss)'}
              </p>
              <p className={`mt-0.5 text-base font-bold tabular-nums sm:text-lg ${totals.margin >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                {totals.margin >= 0 ? '+' : ''}{formatRupee(totals.margin)}
              </p>
              {totals.buy > 0 && (
                <p className={`text-[10px] font-bold tabular-nums ${totals.marginPct >= 0 ? 'text-[var(--ios-green)]' : 'text-[var(--ios-red)]'}`}>
                  {Math.abs(totals.marginPct)}% {totals.marginPct >= 0 ? 'નફો' : 'ખોટ'}
                </p>
              )}
            </div>
          </div>

          {/* Payment Mode (ઉધાર / રોકડ / UPI) MOVED DOWN right before Notes */}
          <div className="ios-card space-y-2.5 p-3">
            <span className="text-xs font-bold text-[var(--ios-label-2)]">પેમેન્ટ મોડ (ઉધાર / રોકડ / UPI)</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--ios-fill)] p-1">
              {(['Udhar', 'Cash', 'UPI'] as PaymentMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => { triggerHaptic(10); setPaymentMode(mode); }}
                  className={`key-press-fx rounded-lg py-2 text-xs font-bold transition sm:text-sm ${
                    paymentMode === mode
                      ? mode === 'Udhar'
                        ? 'bg-[var(--ios-red)] text-white ios-shadow'
                        : 'bg-[var(--ios-surface)] text-[var(--ios-label)] ios-shadow'
                      : 'text-[var(--ios-label-2)]'
                  }`}
                >
                  {mode === 'Udhar' ? 'ઉધાર (Udhar)' : mode === 'Cash' ? 'રોકડ (Cash)' : 'UPI'}
                </button>
              ))}
            </div>

            {paymentMode === 'Udhar' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ios-red-bg)] px-3 py-2">
                <label className="flex items-center gap-2 text-xs font-bold text-[var(--ios-label)]">
                  <span>અત્યારે જમા ₹:</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={paidNow}
                    onChange={(e) => {
                      setFormError(null);
                      setPaidNow(sanitizeDecimal(e.target.value));
                    }}
                    className="w-24 rounded-lg bg-[var(--ios-surface)] px-2.5 py-1 text-sm font-bold tabular-nums focus:outline-none"
                  />
                </label>
                <span className="text-xs font-bold tabular-nums text-[var(--ios-red)] sm:text-sm">
                  બાકી ઉધાર (ખરીદી પર): {formatRupee(totals.due)}
                </span>
              </div>
            )}
          </div>

          {/* Remarks */}
          <div className="ios-card p-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[var(--ios-label-2)]">નોંધ / રિમાર્કસ</span>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="દા.ત. રોકડેથી ચૂકવ્યા / બાકી રકમ..."
                className="w-full rounded-xl bg-[var(--ios-fill)] px-3 py-2 text-sm text-[var(--ios-label)] focus:outline-none focus:ring-2 focus:ring-[var(--ios-blue)]/40"
              />
            </label>
          </div>

          {/* Compact Collapsible Multi-Photo Section */}
          <div className="ios-card p-2.5">
            <button
              type="button"
              onClick={() => setPhotosOpen((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-bold text-[var(--ios-label-2)]"
            >
              <span>📷 બિલ ફોટો ({photoDataUrls.length})</span>
              <span className="text-[var(--ios-blue)]">{photosOpen ? 'છુપાવો ▲' : 'ફોટો ઉમેરો / જુઓ ▼'}</span>
            </button>
            {(photosOpen || photoDataUrls.length > 0) && (
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openLiveCamera()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--ios-blue)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Camera className="h-3.5 w-3.5" /> કેમેરા
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--ios-fill)] px-3 py-1.5 text-xs font-semibold text-[var(--ios-label)]">
                    <ImagePlus className="h-3.5 w-3.5" /> ગેલેરી (Multiple)
                    <input type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoSelect} />
                  </label>
                </div>
                {photoDataUrls.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {photoDataUrls.map((url, idx) => (
                      <div key={idx} className="relative overflow-hidden rounded-xl border border-[var(--ios-separator)] bg-black/5">
                        <img
                          src={url}
                          alt={`બિલ ફોટો ${idx + 1}`}
                          onClick={() => setLightboxUrl(url)}
                          className="h-24 w-full cursor-zoom-in object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoDataUrls((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[10px] font-bold text-white"
                          aria-label="ફોટો હટાવો"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3.5 py-2.5 shadow-sm">
            <span className="truncate text-[11px] font-semibold text-[var(--ios-label-2)]">
              {draftSavedAt ? `ડ્રાફ્ટ સેવ: ${draftSavedAt}` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="key-press-fx inline-flex items-center gap-1.5 rounded-xl bg-[var(--ios-amber-bg)] px-3.5 py-2 text-xs font-bold text-[var(--ios-amber)] sm:text-sm"
              >
                <Save className="h-4 w-4" /> ડ્રાફ્ટમાં રાખો
              </button>
              <button
                type="submit"
                className={`key-press-fx inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white transition sm:text-sm ${
                  justSaved ? 'bg-[var(--ios-green)]' : 'bg-[var(--ios-blue)]'
                }`}
              >
                <Check className="h-4 w-4" /> {justSaved ? 'સેવ થયું!' : 'બિલ સેવ કરો'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {cameraOpen && (
        <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/95 p-4">
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-black">
            <video ref={videoRef} playsInline muted className="max-h-[70dvh] w-full object-contain" />
            {cameraError && <p className="p-4 text-center text-sm text-white">{cameraError}</p>}
          </div>
          <div className="mt-4 flex items-center gap-3">
            {!cameraError && (
              <button
                type="button"
                onClick={captureFromVideo}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--ios-blue)] px-6 py-3 text-sm font-bold text-white"
              >
                <Camera className="h-5 w-5" /> ફોટો લો
              </button>
            )}
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white"
            >
              બંધ કરો
            </button>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img src={lightboxUrl} alt="બિલ ફોટો" className="max-h-[90dvh] max-w-full rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
};
