export type CurrencyCode = 'TRY' | 'USD' | 'EUR';
export type AccountType = 'bank' | 'cash' | 'savings' | 'card';
export type AccountTrackingMode = 'all' | 'checking' | 'card' | 'savings' | 'debts';
export type TransactionType = 'income' | 'expense';
export type BillStatus = 'paid' | 'pending' | 'none';
export type TransactionSource = 'manual' | 'ocr' | 'recurring';
export type ThemeMode = 'light' | 'dark';
export type DebtAssetType =
  | 'TRY'
  | 'USD'
  | 'EUR'
  | 'XAU_GRAM'
  | 'XAU_QUARTER'
  | 'XAU_HALF'
  | 'XAU_FULL';
export type DebtStatus = 'open' | 'closed';

export interface TrackedProfile {
  id: string;
  ownerId: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Account {
  id: string;
  ownerId: string;
  profileId: string;
  name: string;
  accountType: AccountType;
  initialBalance: number;
  institution: string;
  interestRate?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  profileId: string;
  type: TransactionType;
  amount: number;
  category: string;
  title: string;
  notes: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  isRecurring: boolean;
  billStatus: BillStatus;
  hasReceipt: boolean;
  receiptId: string;
  receiptName: string;
  source: TransactionSource;
  createdAt?: string;
  updatedAt?: string;
}

export interface BudgetLimit {
  id: string;
  ownerId: string;
  profileId: string;
  category: string;
  monthlyLimit: number;
  alertThreshold: number; // e.g., 80 (%)
  createdAt?: string;
  updatedAt?: string;
}

export interface ReceiptAttachment {
  id: string;
  ownerId: string;
  transactionId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  createdAt?: string;
}

export interface BackupLog {
  id: string;
  ownerId: string;
  label: string;
  transactionCount: number;
  accountCount: number;
  checksum: string;
  createdAt: string;
}

export interface UserSettings {
  displayName: string;
  currency: CurrencyCode;
  theme: ThemeMode;
  monthlyGlobalLimit: number;
  pinEnabled: boolean;
  ecoMode?: boolean;
}

export interface SpendingAlert {
  id: string;
  scope: 'global' | 'category';
  category: string;
  severity: 'warning' | 'exceeded';
  spent: number;
  limit: number;
  ratio: number; // 0..N
  message: string;
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  percentage: number;
  count: number;
  color: string;
}

export interface MonthlySummary {
  monthKey: string;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  savingsRate: number;
  paidBillsCount: number;
  pendingBillsCount: number;
  pendingBillsTotal: number;
}

export interface YearlyMonthSummary {
  monthKey: string;
  monthIndex: number;
  monthLabel: string;
  income: number;
  expense: number;
  net: number;
}

export interface YearlyReport {
  year: number;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  savingsRate: number;
  months: YearlyMonthSummary[];
  topCategories: CategoryBreakdownItem[];
}

export const EXPENSE_CATEGORIES = [
  'Kredi Kartı',
  'Elektrik',
  'Su',
  'Doğalgaz',
  'Cep Telefonu',
  'İnternet',
  'Market',
  'Sigara',
  'Aile & Destek',
  'Kurs & Eğitim',
  'Hesaba Aktarım',
  'Kira & Aidat',
  'Yeme & İçme',
  'Ulaşım & Yakıt',
  'Sağlık',
  'Giyim & Alışveriş',
  'Kredi & Taksit',
  'Diğer Gider',
] as const;

export const INCOME_CATEGORIES = [
  'Maaş',
  'Hesapta Kalan',
  'Ek Gelir',
  'Birikim Yatırma',
  'Kart Ödemesi',
  'Yatırım & Faiz',
  'İade & Prim',
  'Diğer Gelir',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  'Kredi Kartı': '#E11D48',
  Elektrik: '#EAB308',
  Su: '#0EA5E9',
  Doğalgaz: '#F97316',
  'Cep Telefonu': '#8B5CF6',
  İnternet: '#06B6D4',
  Faturalar: '#0284C7',
  Market: '#0D9488',
  Sigara: '#78716C',
  'Aile & Destek': '#EC4899',
  'Kurs & Eğitim': '#2563EB',
  'Hesaba Aktarım': '#10B981',
  'Kira & Aidat': '#334155',
  'Yeme & İçme': '#D97706',
  'Ulaşım & Yakıt': '#4F46E5',
  Sağlık: '#BE123C',
  'Giyim & Alışveriş': '#C026D3',
  Eğitim: '#2563EB',
  'Eğlence & Abonelik': '#EA580C',
  'Kredi & Taksit': '#DC2626',
  'Diğer Gider': '#64748B',
  Maaş: '#16A34A',
  'Hesapta Kalan': '#0284C7',
  'Ek Gelir': '#059669',
  'Birikim Yatırma': '#0D9488',
  'Kart Ödemesi': '#16A34A',
  'Yatırım & Faiz': '#0D9488',
  'İade & Prim': '#0EA5E9',
  'Diğer Gelir': '#475569',
};

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Vadesiz Hesap',
  cash: 'Nakit Cüzdan',
  savings: 'Birikim Hesabı',
  card: 'Kredi Kartı',
};

export interface DebtRecord {
  id: string;
  ownerId: string;
  profileId: string;
  lenderName: string;
  purpose: string;
  assetType: DebtAssetType;
  quantity: number;
  paidQuantity: number;
  conversionRate: number;
  convertedTryTotal: number;
  date: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  status: DebtStatus;
  closedAt: string; // YYYY-MM-DD or ''
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export const DEBT_ASSET_LABELS: Record<DebtAssetType, string> = {
  TRY: 'Türk Lirası (TL)',
  USD: 'Amerikan Doları ($)',
  EUR: 'Euro (€)',
  XAU_GRAM: 'Gram Altın',
  XAU_QUARTER: 'Çeyrek Altın',
  XAU_HALF: 'Yarım Altın',
  XAU_FULL: 'Tam Altın',
};

export const DEBT_ASSET_UNITS: Record<DebtAssetType, string> = {
  TRY: '₺',
  USD: 'USD',
  EUR: 'EUR',
  XAU_GRAM: 'gr',
  XAU_QUARTER: 'Adet',
  XAU_HALF: 'Adet',
  XAU_FULL: 'Adet',
};

export const DEFAULT_DEBT_RATES: Record<DebtAssetType, number> = {
  TRY: 1,
  USD: 35.5,
  EUR: 38.2,
  XAU_GRAM: 3150,
  XAU_QUARTER: 5150,
  XAU_HALF: 10300,
  XAU_FULL: 20600,
};

export const TURKISH_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

export const TURKISH_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
] as const;
