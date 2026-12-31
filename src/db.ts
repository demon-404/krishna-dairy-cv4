import Dexie, { type Table } from 'dexie';
import type {
  AuditEntry,
  BackupPayload,
  Bill,
  Customer,
  Dealer,
  DraftBill,
  DudhEntry,
  KharchEntry,
  MasterItem,
  TrashEntry,
  VakarEntry,
} from './types';

export class KrishnaDairyDB extends Dexie {
  bills!: Table<Bill, string>;
  masterItems!: Table<MasterItem, string>;
  dealers!: Table<Dealer, string>;
  customers!: Table<Customer, string>;
  drafts!: Table<DraftBill, string>;
  dudhEntries!: Table<DudhEntry, string>;
  vakarEntries!: Table<VakarEntry, string>;
  kharchEntries!: Table<KharchEntry, string>;
  trash!: Table<TrashEntry, string>;
  auditLogs!: Table<AuditEntry, string>;

  constructor() {
    super('KrishnaDairyCV4DB');
    this.version(1).stores({
      bills: 'id, date, dealerName, paymentMode, updatedAt',
      masterItems: 'id, name, parentGroup, updatedAt',
      dealers: 'id, &key, name',
      customers: 'id, name, phone',
      drafts: 'id, savedAt, date, dealerName',
      dudhEntries: 'id, date, shift',
      vakarEntries: 'id, date, type',
      kharchEntries: 'id, date, category, person',
      trash: 'id, deletedAt',
      auditLogs: 'id, ts',
    });
  }
}

export const db = new KrishnaDairyDB();

export function normalizePartyKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function logAudit(action: string, detail: string): Promise<void> {
  await db.auditLogs.add({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    ts: new Date().toLocaleString('en-IN'),
    action,
    detail,
  });
  const total = await db.auditLogs.count();
  if (total > 60) {
    const oldest = await db.auditLogs.orderBy('id').limit(total - 60).toArray();
    await db.auditLogs.bulkDelete(oldest.map((x) => x.id));
  }
}

export async function moveBillToTrash(bill: Bill): Promise<void> {
  await db.trash.put({
    id: bill.id,
    deletedAt: new Date().toISOString(),
    bill,
  });
  await db.bills.delete(bill.id);
  await logAudit('ડિલીટ', `${bill.billNumber ? `#${bill.billNumber} • ` : ''}${bill.dealerName}`);
  const total = await db.trash.count();
  if (total > 30) {
    const oldest = await db.trash.orderBy('deletedAt').limit(total - 30).toArray();
    await db.trash.bulkDelete(oldest.map((x) => x.id));
  }
}

export async function ensureDealerFromBill(dealerName: string, phone: string): Promise<Dealer | null> {
  const clean = dealerName.trim();
  if (!clean) return null;
  const key = normalizePartyKey(clean);
  const existing = await db.dealers.where('key').equals(key).first();
  if (existing) {
    if (phone.trim() && !existing.phone) {
      await db.dealers.update(existing.id, { phone: phone.trim() });
    }
    return existing;
  }
  const newDealer: Dealer = {
    id: `dealer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    key,
    name: clean,
    phone: phone.trim(),
    notes: '',
    autoAdded: true,
    createdAt: new Date().toISOString(),
  };
  await db.dealers.add(newDealer);
  return newDealer;
}

export async function seedInitialDataIfEmpty(): Promise<void> {
  const itemCount = await db.masterItems.count();
  if (itemCount === 0) {
    const now = new Date().toISOString();
    const defaults: MasterItem[] = [
      { id: 'm_mag', name: 'મગ', parentGroup: 'કઠોળ', subItem: 'મગ', variant: '1kg', baseUnit: 'kg', buyRate: 92, sellRate: 110, stockQty: 25, lowStockThreshold: 5, updatedAt: now },
      { id: 'm_khand', name: 'ખાંડ', parentGroup: 'અનાજ/કિરાણા', subItem: 'ખાંડ', variant: '1kg', baseUnit: 'kg', buyRate: 41, sellRate: 46, stockQty: 50, lowStockThreshold: 10, updatedAt: now },
      { id: 'm_chokha', name: 'ચોખા', parentGroup: 'અનાજ/કિરાણા', subItem: 'ચોખા', variant: '1kg', baseUnit: 'kg', buyRate: 48, sellRate: 56, stockQty: 40, lowStockThreshold: 8, updatedAt: now },
      { id: 'm_ghau', name: 'ઘઉં', parentGroup: 'અનાજ/કિરાણા', subItem: 'ઘઉં', variant: '1kg', baseUnit: 'kg', buyRate: 30, sellRate: 35, stockQty: 60, lowStockThreshold: 10, updatedAt: now },
      { id: 'm_tel', name: 'સિંગતેલ', parentGroup: 'તેલ', subItem: 'સિંગતેલ', variant: '1L', baseUnit: 'L', buyRate: 158, sellRate: 175, stockQty: 18, lowStockThreshold: 4, updatedAt: now },
      { id: 'm_dudh', name: 'દૂધ - આખું', parentGroup: 'ડેરી', subItem: 'દૂધ', variant: 'આખું', baseUnit: 'L', buyRate: 58, sellRate: 64, stockQty: 20, lowStockThreshold: 5, updatedAt: now },
      { id: 'm_chhash', name: 'છાશ', parentGroup: 'ડેરી', subItem: 'છાશ', variant: '1L', baseUnit: 'L', buyRate: 22, sellRate: 30, stockQty: 12, lowStockThreshold: 3, updatedAt: now },
      { id: 'm_dahi', name: 'દહીં', parentGroup: 'ડેરી', subItem: 'દહીં', variant: '1kg', baseUnit: 'kg', buyRate: 62, sellRate: 80, stockQty: 6, lowStockThreshold: 2, updatedAt: now },
      { id: 'm_ghee', name: 'ઘી', parentGroup: 'ડેરી', subItem: 'ઘી', variant: '1kg', baseUnit: 'kg', buyRate: 590, sellRate: 680, stockQty: 4, lowStockThreshold: 2, updatedAt: now },
      { id: 'm_tuver', name: 'તુવેર દાળ', parentGroup: 'કઠોળ', subItem: 'તુવેર દાળ', variant: '1kg', baseUnit: 'kg', buyRate: 138, sellRate: 160, stockQty: 15, lowStockThreshold: 4, updatedAt: now },
      { id: 'm_chana', name: 'ચણા', parentGroup: 'કઠોળ', subItem: 'ચણા', variant: '1kg', baseUnit: 'kg', buyRate: 68, sellRate: 80, stockQty: 20, lowStockThreshold: 5, updatedAt: now },
      { id: 'm_jeeru', name: 'જીરું', parentGroup: 'મસાલા', subItem: 'જીરું', variant: '1kg', baseUnit: 'kg', buyRate: 310, sellRate: 380, stockQty: 2, lowStockThreshold: 2, updatedAt: now },
    ];
    await db.masterItems.bulkPut(defaults);
  }

  // Remove legacy seeded default dealers if present
  await db.dealers.bulkDelete(['d_1', 'd_2']);

  // Seed 1 complex dummy bill if bills table is empty
  const billCount = await db.bills.count();
  if (billCount === 0) {
    const now = new Date().toISOString();
    const today = todayISO();
    await db.bills.put({
      id: 'dummy_complex_1',
      billNumber: '401',
      date: today,
      billType: 'sale',
      paymentMode: 'Udhar',
      dealerName: 'રમેશભાઈ પટેલ',
      dealerPhone: '9879012345',
      paidAmount: 500,
      dueAmount: 650, // totalBuying (1150) - paidAmount (500)
      remarks: '1 કોમ્પ્લેક્સ ટેસ્ટ બિલ (ઉધાર + Auto ÷ + નફો%)',
      items: [
        { id: 'dc_1', name: 'મગ', qtyText: '2.5kg', qty: 2.5, qtyUnit: 'kg', buyRate: 92, buyTotal: 230, sellRate: 110, sellTotal: 275, margin: 45, autoBuyMode: false, unit: 'kg' },
        { id: 'dc_2', name: 'સિંગતેલ', qtyText: '2L', qty: 2, qtyUnit: 'L', buyRate: 150, buyTotal: 300, sellRate: 175, sellTotal: 350, margin: 50, autoBuyMode: true, unit: 'L' },
        { id: 'dc_3', name: 'જીરું', qtyText: '2kg', qty: 2, qtyUnit: 'kg', buyRate: 310, buyTotal: 620, sellRate: 380, sellTotal: 760, margin: 140, autoBuyMode: false, unit: 'kg' },
      ],
      totalBuying: 1150,
      totalSelling: 1385,
      totalMargin: 235,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    db.bills.clear(),
    db.masterItems.clear(),
    db.dealers.clear(),
    db.customers.clear(),
    db.drafts.clear(),
    db.dudhEntries.clear(),
    db.vakarEntries.clear(),
    db.kharchEntries.clear(),
    db.trash.clear(),
    db.auditLogs.clear(),
  ]);
}

export async function exportBackupJson(): Promise<string> {
  const [bills, masterItems, dealers, customers, dudhEntries, vakarEntries, kharchEntries] = await Promise.all([
    db.bills.toArray(),
    db.masterItems.toArray(),
    db.dealers.toArray(),
    db.customers.toArray(),
    db.dudhEntries.toArray(),
    db.vakarEntries.toArray(),
    db.kharchEntries.toArray(),
  ]);
  const payload: BackupPayload = {
    app: 'ShriKrishnaDairyCV4',
    version: 4,
    exportedAt: new Date().toISOString(),
    bills,
    masterItems,
    dealers,
    customers,
    dudhEntries,
    vakarEntries,
    kharchEntries,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(raw: string): Promise<{ bills: number; items: number; dealers: number }> {
  const parsed = JSON.parse(raw) as Partial<BackupPayload>;
  if (Array.isArray(parsed.masterItems)) await db.masterItems.bulkPut(parsed.masterItems);
  if (Array.isArray(parsed.dealers)) await db.dealers.bulkPut(parsed.dealers);
  if (Array.isArray(parsed.customers)) await db.customers.bulkPut(parsed.customers);
  if (Array.isArray(parsed.bills)) await db.bills.bulkPut(parsed.bills);
  if (Array.isArray(parsed.dudhEntries)) await db.dudhEntries.bulkPut(parsed.dudhEntries);
  if (Array.isArray(parsed.vakarEntries)) await db.vakarEntries.bulkPut(parsed.vakarEntries);
  if (Array.isArray(parsed.kharchEntries)) await db.kharchEntries.bulkPut(parsed.kharchEntries);
  return {
    bills: parsed.bills?.length ?? 0,
    items: parsed.masterItems?.length ?? 0,
    dealers: parsed.dealers?.length ?? 0,
  };
}

/**
 * Reads data from CV3's IndexedDB (`KrishnaDairyCV3DB`) on the same origin
 * and merges it into CV4 (`KrishnaDairyCV4DB`) without touching CV3.
 */
export async function importFromCV3IndexedDB(): Promise<{ bills: number; items: number; dealers: number }> {
  const cv3 = new Dexie('KrishnaDairyCV3DB');
  cv3.version(2).stores({
    bills: 'id, date, dealerName, paymentMode, updatedAt',
    masterItems: 'id, name, parentGroup, updatedAt',
    dealers: 'id, &key, name',
    customers: 'id, name, phone',
    drafts: 'id',
    dudhEntries: 'id, date, shift',
    vakarEntries: 'id, date, type',
    kharchEntries: 'id, date',
    trash: 'id, deletedAt',
    auditLogs: 'id, ts',
  });
  await cv3.open();
  try {
    const [bills, masterItems, dealers, customers, dudhEntries, vakarEntries, kharchEntries] = await Promise.all([
      cv3.table('bills').toArray().catch(() => []),
      cv3.table('masterItems').toArray().catch(() => []),
      cv3.table('dealers').toArray().catch(() => []),
      cv3.table('customers').toArray().catch(() => []),
      cv3.table('dudhEntries').toArray().catch(() => []),
      cv3.table('vakarEntries').toArray().catch(() => []),
      cv3.table('kharchEntries').toArray().catch(() => []),
    ]);
    if (masterItems.length) await db.masterItems.bulkPut(masterItems as MasterItem[]);
    if (dealers.length) await db.dealers.bulkPut(dealers as Dealer[]);
    if (customers.length) await db.customers.bulkPut(customers as Customer[]);
    if (bills.length) await db.bills.bulkPut(bills as Bill[]);
    if (dudhEntries.length) await db.dudhEntries.bulkPut(dudhEntries as DudhEntry[]);
    if (vakarEntries.length) await db.vakarEntries.bulkPut(vakarEntries as VakarEntry[]);
    if (kharchEntries.length) await db.kharchEntries.bulkPut(kharchEntries as KharchEntry[]);
    return { bills: bills.length, items: masterItems.length, dealers: dealers.length };
  } finally {
    cv3.close();
  }
}
