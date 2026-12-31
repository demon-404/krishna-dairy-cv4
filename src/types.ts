export type PaymentMode = 'Cash' | 'UPI' | 'Udhar';
export type BillType = 'sale' | 'purchase';
export type QtyUnit = 'kg' | 'g' | 'L' | 'ml' | 'pcs' | 'pack';
export type KharchCategory = 'dukan' | 'ghar';
export type GharPerson = 'રજનીશ' | 'ચંદ્રેશ';

export interface BillItem {
  id: string;
  name: string;
  qtyText: string;
  qty: number; // Always stored in base unit (kg, L, pcs, pack)
  qtyUnit?: QtyUnit; // Display unit selected by user
  buyRate: number;
  buyTotal: number;
  sellRate: number;
  sellTotal: number;
  margin: number;
  autoBuyMode?: boolean; // true when user drove row via Kul Kharidi (Auto ÷)
  unit: string;
}

export interface UdharPayment {
  id: string;
  date: string;
  amount: number;
  mode: 'Cash' | 'UPI';
  note: string;
}

export interface Bill {
  id: string;
  billNumber: string;
  date: string; // YYYY-MM-DD
  billType: BillType;
  paymentMode: PaymentMode;
  dealerName: string;
  dealerPhone: string;
  paidAmount: number;
  dueAmount: number;
  payments?: UdharPayment[];
  remarks: string;
  photoDataUrl?: string;
  photoDataUrls?: string[];
  items: BillItem[];
  totalBuying: number;
  totalSelling: number;
  totalMargin: number;
  createdAt: string;
  updatedAt: string;
}

export interface MasterItem {
  id: string;
  name: string;
  parentGroup: string;
  subItem?: string;
  variant?: string;
  baseUnit: 'kg' | 'L' | 'pcs' | 'pack';
  buyRate: number;
  sellRate: number;
  stockQty: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface Dealer {
  id: string;
  key: string;
  name: string;
  phone: string;
  notes: string;
  autoAdded?: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  village: string;
  udharBalance: number;
  payments?: UdharPayment[];
  notes: string;
  createdAt: string;
}

export interface DudhEntry {
  id: string;
  date: string;
  shift: 'સવાર' | 'સાંજ';
  item: string;
  liters: number;
  rate: number;
  amount: number;
}

export interface VakarEntry {
  id: string;
  date: string;
  type: 'in' | 'out';
  mode: 'Cash' | 'UPI';
  label: string;
  amount: number;
}

export interface KharchEntry {
  id: string;
  date: string;
  label: string;
  amount: number;
  category?: KharchCategory; // 'dukan' = દુકાન ખર્ચ, 'ghar' = ઘર ખર્ચ
  person?: GharPerson; // 'રજનીશ' | 'ચંદ્રેશ' (only for ghar kharch)
}

export interface TrashEntry {
  id: string;
  deletedAt: string;
  bill: Bill;
}

export interface AuditEntry {
  id: string;
  ts: string;
  action: string;
  detail: string;
}

export interface DraftBill {
  id: string;
  billNumber: string;
  date: string;
  paymentMode: PaymentMode;
  dealerName: string;
  dealerPhone: string;
  paidNow: string;
  remarks: string;
  photoDataUrl?: string;
  photoDataUrls?: string[];
  items: BillItem[];
  savedAt: string;
}

export interface BackupPayload {
  app: 'ShriKrishnaDairyCV3' | 'ShriKrishnaDairyCV4';
  version: number;
  exportedAt: string;
  bills: Bill[];
  masterItems: MasterItem[];
  dealers: Dealer[];
  customers: Customer[];
  dudhEntries?: DudhEntry[];
  vakarEntries?: VakarEntry[];
  kharchEntries?: KharchEntry[];
}
