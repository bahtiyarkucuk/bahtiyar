import {
  CATEGORY_COLORS,
  DEBT_ASSET_LABELS,
  DEBT_ASSET_UNITS,
  TURKISH_MONTHS,
  TURKISH_MONTHS_SHORT,
  type Account,
  type BudgetLimit,
  type CategoryBreakdownItem,
  type CurrencyCode,
  type DebtAssetType,
  type DebtRecord,
  type MonthlySummary,
  type SpendingAlert,
  type Transaction,
  type TransactionType,
  type YearlyMonthSummary,
  type YearlyReport,
} from '../types/finance';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'TRY', masked = false): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₺';
  if (masked) {
    return `•••••• ${symbol}`;
  }
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${formatted} ${symbol}`;
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'TRY', masked = false): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₺';
  if (masked) {
    return `•••• ${symbol}`;
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')}M ${symbol}`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(1).replace('.', ',')}B ${symbol}`;
  }
  return `${sign}${Math.round(abs)} ${symbol}`;
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return `${TURKISH_MONTHS[monthIdx]} ${year}`;
}

export function filterByProfile<T extends { profileId: string }>(items: T[], profileId: string): T[] {
  if (!profileId) return items;
  return items.filter((item) => item.profileId === profileId);
}

export function isDecemberMonth(dateStr: string): boolean {
  return /^\d{4}-12-\d{2}$/.test(dateStr);
}

export function splitDecemberTransactions(transactions: Transaction[]): {
  kept: Transaction[];
  removed: Transaction[];
} {
  const kept: Transaction[] = [];
  const removed: Transaction[] = [];
  for (const tx of transactions) {
    if (isDecemberMonth(tx.date)) {
      kept.push(tx);
    } else {
      removed.push(tx);
    }
  }
  return { kept, removed };
}

export function pruneOrphanedReceipts<T extends { id: string }>(
  receipts: Record<string, T>,
  remainingTransactions: Transaction[],
): Record<string, T> {
  const activeIds = new Set(
    remainingTransactions.filter((t) => t.hasReceipt && t.receiptId).map((t) => t.receiptId),
  );
  const next: Record<string, T> = {};
  for (const [id, rec] of Object.entries(receipts)) {
    if (activeIds.has(id)) {
      next[id] = rec;
    }
  }
  return next;
}

export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function isCategoryInList(candidate: string, categories: readonly string[]): boolean {
  const normalized = normalizeCategoryName(candidate).toLocaleLowerCase('tr-TR');
  if (!normalized) return false;
  return categories.some((c) => c.toLocaleLowerCase('tr-TR') === normalized);
}

export function mergeCategories(defaults: readonly string[], custom: readonly string[]): string[] {
  const result = [...defaults];
  for (const raw of custom) {
    const clean = normalizeCategoryName(raw);
    if (clean && !isCategoryInList(clean, result)) {
      result.push(clean);
    }
  }
  return result;
}

const CUSTOM_PALETTE = ['#0891B2', '#7C3AED', '#DB2777', '#65A30D', '#EA580C', '#0284C7'];

export function getCategoryColor(category: string): string {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  return CUSTOM_PALETTE[Math.abs(hash) % CUSTOM_PALETTE.length];
}

/**
 * Calculates live balance of a single account:
 * initialBalance + realized income - realized expense.
 * Pending bills (`billStatus === 'pending'`) do not affect actual account balance until marked paid.
 */
export function computeAccountBalance(account: Account, transactions: Transaction[]): number {
  let balance = account.initialBalance;
  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    if (tx.billStatus === 'pending') continue;
    if (tx.type === 'income') {
      balance += tx.amount;
    } else {
      balance -= tx.amount;
    }
  }
  return Math.round(balance * 100) / 100;
}

export function computeTotalRemainingBalance(accounts: Account[], transactions: Transaction[]): number {
  const total = accounts.reduce((sum, acc) => sum + computeAccountBalance(acc, transactions), 0);
  return Math.round(total * 100) / 100;
}

export interface InterestProjectionInput {
  principal: number;
  annualRate?: number; // Varsayılan %31
  days?: number;
  withholdingRate?: number; // Stopaj %
}

export interface InterestProjectionResult {
  principal: number;
  annualRate: number;
  days: number;
  withholdingRate: number;
  dailyGross: number;
  dailyNet: number;
  periodGross: number;
  periodNet: number;
  monthlyGross: number;
  monthlyNet: number;
  yearlyGross: number;
  yearlyNet: number;
  finalBalanceGross: number;
  finalBalanceNet: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Günlük vadeli birikim hesabı faiz hesaplaması:
 * Günlük Brüt = Anapara * (Yıllık Oran / 100) / 365
 */
export function computeInterestProjection({
  principal,
  annualRate = 31,
  days = 1,
  withholdingRate = 0,
}: InterestProjectionInput): InterestProjectionResult {
  const safePrincipal = Number.isFinite(principal) && principal > 0 ? principal : 0;
  const safeRate = Number.isFinite(annualRate) && annualRate > 0 ? annualRate : 0;
  const safeDays = Number.isFinite(days) && days > 0 ? Math.round(days) : 1;
  const safeTax = Number.isFinite(withholdingRate) ? Math.min(100, Math.max(0, withholdingRate)) : 0;
  const taxFactor = 1 - safeTax / 100;

  const dailyRaw = (safePrincipal * (safeRate / 100)) / 365;
  const periodRaw = dailyRaw * safeDays;
  const monthlyRaw = dailyRaw * 30;
  const yearlyRaw = safePrincipal * (safeRate / 100);

  const dailyGross = round2(dailyRaw);
  const dailyNet = round2(dailyRaw * taxFactor);
  const periodGross = round2(periodRaw);
  const periodNet = round2(periodRaw * taxFactor);
  const monthlyGross = round2(monthlyRaw);
  const monthlyNet = round2(monthlyRaw * taxFactor);
  const yearlyGross = round2(yearlyRaw);
  const yearlyNet = round2(yearlyRaw * taxFactor);

  return {
    principal: round2(safePrincipal),
    annualRate: safeRate,
    days: safeDays,
    withholdingRate: safeTax,
    dailyGross,
    dailyNet,
    periodGross,
    periodNet,
    monthlyGross,
    monthlyNet,
    yearlyGross,
    yearlyNet,
    finalBalanceGross: round2(safePrincipal + periodGross),
    finalBalanceNet: round2(safePrincipal + periodNet),
  };
}

export interface CreditCardSummary {
  periodSpend: number;
  periodPayments: number;
  currentDebt: number;
  transactionCount: number;
}

export function computeCreditCardSummary(
  cardAccounts: Account[],
  transactions: Transaction[],
  monthKey: string,
): CreditCardSummary {
  const cardIds = new Set(cardAccounts.map((a) => a.id));
  let periodSpend = 0;
  let periodPayments = 0;
  let allTimeSpend = 0;
  let allTimePayments = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (!cardIds.has(tx.accountId)) continue;
    if (tx.billStatus === 'pending') continue;
    if (tx.type === 'expense') {
      allTimeSpend += tx.amount;
      if (getMonthKey(tx.date) === monthKey) {
        periodSpend += tx.amount;
        transactionCount += 1;
      }
    } else {
      allTimePayments += tx.amount;
      if (getMonthKey(tx.date) === monthKey) {
        periodPayments += tx.amount;
        transactionCount += 1;
      }
    }
  }

  const openingOffset = cardAccounts.reduce((s, acc) => s + acc.initialBalance, 0);
  const currentDebt = Math.max(0, round2(allTimeSpend - allTimePayments - openingOffset));

  return {
    periodSpend: round2(periodSpend),
    periodPayments: round2(periodPayments),
    currentDebt,
    transactionCount,
  };
}

export interface SavingsSummary {
  currentBalance: number;
  periodDeposited: number;
  periodWithdrawn: number;
  netChange: number;
  transactionCount: number;
}

export function computeSavingsSummary(
  savingsAccounts: Account[],
  transactions: Transaction[],
  monthKey: string,
): SavingsSummary {
  const savingsIds = new Set(savingsAccounts.map((a) => a.id));
  let periodDeposited = 0;
  let periodWithdrawn = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (!savingsIds.has(tx.accountId)) continue;
    if (tx.billStatus === 'pending') continue;
    if (getMonthKey(tx.date) !== monthKey) continue;
    transactionCount += 1;
    if (tx.type === 'income') {
      periodDeposited += tx.amount;
    } else {
      periodWithdrawn += tx.amount;
    }
  }

  return {
    currentBalance: computeTotalRemainingBalance(savingsAccounts, transactions),
    periodDeposited: round2(periodDeposited),
    periodWithdrawn: round2(periodWithdrawn),
    netChange: round2(periodDeposited - periodWithdrawn),
    transactionCount,
  };
}

export interface CheckingSummary {
  currentBalance: number;
  periodIncome: number;
  periodExpense: number;
  netChange: number;
  transactionCount: number;
}

export function computeCheckingSummary(
  checkingAccounts: Account[],
  transactions: Transaction[],
  monthKey: string,
): CheckingSummary {
  const checkingIds = new Set(checkingAccounts.map((a) => a.id));
  let periodIncome = 0;
  let periodExpense = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (!checkingIds.has(tx.accountId)) continue;
    if (tx.billStatus === 'pending') continue;
    if (getMonthKey(tx.date) !== monthKey) continue;
    transactionCount += 1;
    if (tx.type === 'income') {
      periodIncome += tx.amount;
    } else {
      periodExpense += tx.amount;
    }
  }

  return {
    currentBalance: computeTotalRemainingBalance(checkingAccounts, transactions),
    periodIncome: round2(periodIncome),
    periodExpense: round2(periodExpense),
    netChange: round2(periodIncome - periodExpense),
    transactionCount,
  };
}

export interface ExtractedStatementItem {
  date: string;
  title: string;
  amount: number;
  type: TransactionType;
  category: string;
  notes: string;
}

export function normalizeExtractedStatementItems(
  rawItems: unknown,
  defaultDate: string,
  expenseCategories: readonly string[],
  incomeCategories: readonly string[],
): ExtractedStatementItem[] {
  if (!Array.isArray(rawItems)) return [];
  const safeDefaultDate = /^\d{4}-\d{2}-\d{2}$/.test(defaultDate)
    ? defaultDate
    : new Date().toISOString().slice(0, 10);

  const normalized: ExtractedStatementItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const rawAmount =
      typeof item.amount === 'number'
        ? item.amount
        : Number(String(item.amount ?? '').replace(/[^\d.,-]/g, '').replace(',', '.'));
    const amount = Number.isFinite(rawAmount) ? Math.round(Math.abs(rawAmount) * 100) / 100 : 0;
    if (amount <= 0 || amount > 100_000_000) continue;

    const txType: TransactionType = item.type === 'income' ? 'income' : 'expense';
    const allowedCats = txType === 'income' ? incomeCategories : expenseCategories;
    const rawCat = typeof item.category === 'string' ? normalizeCategoryName(item.category) : '';
    const matchedCat =
      allowedCats.find((c) => c.toLocaleLowerCase('tr-TR') === rawCat.toLocaleLowerCase('tr-TR')) ??
      (txType === 'income' ? 'Kart Ödemesi' : 'Diğer Gider');

    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : safeDefaultDate;

    const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
    const title = (rawTitle || matchedCat).slice(0, 120);

    const rawNotes = typeof item.notes === 'string' ? item.notes.trim() : '';
    const notes = rawNotes.slice(0, 250);

    normalized.push({
      date,
      title,
      amount,
      type: txType,
      category: matchedCat,
      notes,
    });
  }

  return normalized;
}

export function computeMonthlySummary(transactions: Transaction[], monthKey: string): MonthlySummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let paidBillsCount = 0;
  let pendingBillsCount = 0;
  let pendingBillsTotal = 0;

  for (const tx of transactions) {
    if (getMonthKey(tx.date) !== monthKey) continue;
    if (tx.type === 'income') {
      if (tx.billStatus !== 'pending') {
        totalIncome += tx.amount;
      }
    } else {
      if (tx.billStatus === 'pending') {
        pendingBillsCount += 1;
        pendingBillsTotal += tx.amount;
      } else {
        totalExpense += tx.amount;
        if (tx.isRecurring && tx.billStatus === 'paid') {
          paidBillsCount += 1;
        }
      }
    }
  }

  totalIncome = Math.round(totalIncome * 100) / 100;
  totalExpense = Math.round(totalExpense * 100) / 100;
  pendingBillsTotal = Math.round(pendingBillsTotal * 100) / 100;
  const netBalance = Math.round((totalIncome - totalExpense) * 100) / 100;
  const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 1000) / 10 : 0;

  return {
    monthKey,
    totalIncome,
    totalExpense,
    netBalance,
    savingsRate,
    paidBillsCount,
    pendingBillsCount,
    pendingBillsTotal,
  };
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  filterPrefix: string, // YYYY-MM or YYYY
  type: TransactionType = 'expense',
  includePending = true,
): CategoryBreakdownItem[] {
  const totals = new Map<string, { amount: number; count: number }>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (!tx.date.startsWith(filterPrefix)) continue;
    if (tx.type !== type) continue;
    if (!includePending && tx.billStatus === 'pending') continue;

    const current = totals.get(tx.category) ?? { amount: 0, count: 0 };
    current.amount += tx.amount;
    current.count += 1;
    totals.set(tx.category, current);
    grandTotal += tx.amount;
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [category, data] of totals.entries()) {
    const roundedAmount = Math.round(data.amount * 100) / 100;
    const percentage = grandTotal > 0 ? Math.round((roundedAmount / grandTotal) * 1000) / 10 : 0;
    items.push({
      category,
      amount: roundedAmount,
      percentage,
      count: data.count,
      color: getCategoryColor(category),
    });
  }

  return items.sort((a, b) => b.amount - a.amount);
}

export function evaluateSpendingAlerts(
  transactions: Transaction[],
  budgets: BudgetLimit[],
  monthlyGlobalLimit: number,
  monthKey: string,
): SpendingAlert[] {
  const alerts: SpendingAlert[] = [];
  const categorySpent = new Map<string, number>();
  let totalMonthlyExpense = 0;

  for (const tx of transactions) {
    if (getMonthKey(tx.date) !== monthKey) continue;
    if (tx.type !== 'expense') continue;
    // Include paid and general expenses; pending scheduled bills count toward projected category spending
    totalMonthlyExpense += tx.amount;
    categorySpent.set(tx.category, (categorySpent.get(tx.category) ?? 0) + tx.amount);
  }

  if (monthlyGlobalLimit > 0) {
    const ratio = totalMonthlyExpense / monthlyGlobalLimit;
    if (ratio >= 1) {
      alerts.push({
        id: `global-${monthKey}`,
        scope: 'global',
        category: 'Genel Aylık Limit',
        severity: 'exceeded',
        spent: Math.round(totalMonthlyExpense * 100) / 100,
        limit: monthlyGlobalLimit,
        ratio,
        message: `Aylık toplam harcama limitiniz (%${Math.round(ratio * 100)}) aşıldı.`,
      });
    } else if (ratio >= 0.85) {
      alerts.push({
        id: `global-${monthKey}`,
        scope: 'global',
        category: 'Genel Aylık Limit',
        severity: 'warning',
        spent: Math.round(totalMonthlyExpense * 100) / 100,
        limit: monthlyGlobalLimit,
        ratio,
        message: `Aylık toplam harcama limitinizin %${Math.round(ratio * 100)}'ine ulaştınız.`,
      });
    }
  }

  for (const budget of budgets) {
    if (budget.monthlyLimit <= 0) continue;
    const spent = Math.round((categorySpent.get(budget.category) ?? 0) * 100) / 100;
    const ratio = spent / budget.monthlyLimit;
    const thresholdRatio = (budget.alertThreshold || 80) / 100;

    if (ratio >= 1) {
      alerts.push({
        id: `cat-${budget.category}-${monthKey}`,
        scope: 'category',
        category: budget.category,
        severity: 'exceeded',
        spent,
        limit: budget.monthlyLimit,
        ratio,
        message: `${budget.category} limiti aşıldı (%${Math.round(ratio * 100)}).`,
      });
    } else if (ratio >= thresholdRatio) {
      alerts.push({
        id: `cat-${budget.category}-${monthKey}`,
        scope: 'category',
        category: budget.category,
        severity: 'warning',
        spent,
        limit: budget.monthlyLimit,
        ratio,
        message: `${budget.category} limitine yaklaşıldı (%${Math.round(ratio * 100)}).`,
      });
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'exceeded' ? -1 : 1;
    }
    return b.ratio - a.ratio;
  });
}

export function computeYearlyReport(transactions: Transaction[], year: number): YearlyReport {
  const yearStr = String(year);
  const months: YearlyMonthSummary[] = TURKISH_MONTHS_SHORT.map((label, idx) => {
    const mNum = String(idx + 1).padStart(2, '0');
    return {
      monthKey: `${yearStr}-${mNum}`,
      monthIndex: idx,
      monthLabel: label,
      income: 0,
      expense: 0,
      net: 0,
    };
  });

  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions) {
    if (!tx.date.startsWith(`${yearStr}-`)) continue;
    if (tx.billStatus === 'pending') continue;
    const mIdx = Number(tx.date.slice(5, 7)) - 1;
    if (mIdx < 0 || mIdx > 11) continue;

    if (tx.type === 'income') {
      months[mIdx].income += tx.amount;
      totalIncome += tx.amount;
    } else {
      months[mIdx].expense += tx.amount;
      totalExpense += tx.amount;
    }
  }

  for (const m of months) {
    m.income = Math.round(m.income * 100) / 100;
    m.expense = Math.round(m.expense * 100) / 100;
    m.net = Math.round((m.income - m.expense) * 100) / 100;
  }

  totalIncome = Math.round(totalIncome * 100) / 100;
  totalExpense = Math.round(totalExpense * 100) / 100;
  const netSavings = Math.round((totalIncome - totalExpense) * 100) / 100;
  const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 1000) / 10 : 0;

  const topCategories = computeCategoryBreakdown(transactions, `${yearStr}-`, 'expense', false);

  return {
    year,
    totalIncome,
    totalExpense,
    netSavings,
    savingsRate,
    months,
    topCategories,
  };
}

export interface TransactionValidationInput {
  title: string;
  amount: number;
  category: string;
  date: string;
  accountId: string;
  notes?: string;
}

export function validateTransactionInput(input: TransactionValidationInput): string | null {
  const title = input.title.trim();
  if (!title || title.length > 120) {
    return 'İşlem başlığı 1 ile 120 karakter arasında olmalıdır.';
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 100_000_000) {
    return 'Tutar 0’dan büyük ve geçerli bir sayı olmalıdır.';
  }
  if (!input.category.trim() || input.category.trim().length > 40) {
    return 'Lütfen geçerli bir kategori seçin.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return 'Tarih YYYY-AA-GG formatında olmalıdır.';
  }
  if (!input.accountId.trim()) {
    return 'Lütfen bir hesap seçin.';
  }
  if ((input.notes ?? '').length > 400) {
    return 'Not alanı en fazla 400 karakter olabilir.';
  }
  return null;
}

/**
 * Prevents spreadsheet formula injection (CWE-1236) and safely escapes CSV cells.
 */
export function sanitizeCsvCell(value: string | number | boolean): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(
  transactions: Transaction[],
  accounts: Account[],
  currency: CurrencyCode,
): string {
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const headers = [
    'Tarih',
    'Tür',
    'Başlık',
    'Kategori',
    'Tutar',
    'Para Birimi',
    'Hesap',
    'Düzenli Ödeme',
    'Ödeme Durumu',
    'Dekont',
    'Kaynak',
    'Notlar',
  ];

  const rows = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => {
      const typeLabel = tx.type === 'income' ? 'Gelir' : 'Gider';
      const billLabel =
        tx.billStatus === 'paid' ? 'Ödendi' : tx.billStatus === 'pending' ? 'Bekliyor' : 'Standart';
      const sourceLabel = tx.source === 'ocr' ? 'OCR Tarama' : tx.source === 'recurring' ? 'Sabit Ödeme' : 'Manuel';
      return [
        tx.date,
        typeLabel,
        tx.title,
        tx.category,
        tx.amount.toFixed(2),
        currency,
        accountMap.get(tx.accountId) ?? 'Hesap',
        tx.isRecurring ? 'Evet' : 'Hayır',
        billLabel,
        tx.hasReceipt ? tx.receiptName || 'Var' : 'Yok',
        sourceLabel,
        tx.notes,
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });

  return `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${rows.join('\n')}`;
}

export function roundQuantity(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10000) / 10000;
}

export function formatAssetQuantity(qty: number, assetType: DebtAssetType): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  const unit = DEBT_ASSET_UNITS[assetType] ?? '';
  const hasFraction = Math.abs(safe - Math.round(safe)) > 0.0001;
  const formatted = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: assetType === 'TRY' ? 2 : hasFraction ? 2 : 0,
    maximumFractionDigits: assetType === 'TRY' ? 2 : 4,
  }).format(safe);
  return `${formatted} ${unit}`.trim();
}

export interface DebtMetrics {
  quantity: number;
  paidQuantity: number;
  remainingQuantity: number;
  conversionRate: number;
  convertedTryTotal: number;
  repaidTryTotal: number;
  remainingTryTotal: number;
  progressPct: number;
  isClosed: boolean;
}

export function computeDebtMetrics(debt: DebtRecord): DebtMetrics {
  const quantity = Math.max(0, roundQuantity(Number(debt.quantity) || 0));
  const rawRate = Number(debt.conversionRate) || 0;
  const conversionRate = debt.assetType === 'TRY' ? 1 : Math.max(0, round2(rawRate));
  const isClosed = debt.status === 'closed';
  const rawPaid = Math.max(0, roundQuantity(Number(debt.paidQuantity) || 0));
  const paidQuantity = isClosed ? quantity : Math.min(quantity, rawPaid);
  const remainingQuantity = isClosed ? 0 : roundQuantity(Math.max(0, quantity - paidQuantity));

  const convertedTryTotal =
    debt.convertedTryTotal > 0 && Number.isFinite(debt.convertedTryTotal) && debt.assetType !== 'TRY'
      ? round2(quantity * conversionRate || debt.convertedTryTotal)
      : round2(quantity * conversionRate);
  const repaidTryTotal = isClosed
    ? convertedTryTotal
    : round2(Math.min(convertedTryTotal, paidQuantity * conversionRate));
  const remainingTryTotal = isClosed
    ? 0
    : round2(Math.max(0, convertedTryTotal - repaidTryTotal));
  const progressPct =
    quantity > 0 ? Math.min(100, Math.round((paidQuantity / quantity) * 1000) / 10) : 0;

  return {
    quantity,
    paidQuantity,
    remainingQuantity,
    conversionRate,
    convertedTryTotal,
    repaidTryTotal,
    remainingTryTotal,
    progressPct,
    isClosed,
  };
}

export interface DebtAssetBreakdownItem {
  assetType: DebtAssetType;
  label: string;
  unit: string;
  openCount: number;
  totalQuantity: number;
  remainingQuantity: number;
  remainingTryTotal: number;
}

export interface DebtPortfolioSummary {
  totalCount: number;
  openCount: number;
  closedCount: number;
  totalBorrowedTry: number;
  totalRepaidTry: number;
  totalRemainingTry: number;
  openAssetBreakdown: DebtAssetBreakdownItem[];
}

export function computeDebtPortfolioSummary(debts: DebtRecord[]): DebtPortfolioSummary {
  let openCount = 0;
  let closedCount = 0;
  let totalBorrowedTry = 0;
  let totalRepaidTry = 0;
  let totalRemainingTry = 0;

  const assetMap = new Map<DebtAssetType, DebtAssetBreakdownItem>();

  for (const debt of debts) {
    const m = computeDebtMetrics(debt);
    totalBorrowedTry += m.convertedTryTotal;
    totalRepaidTry += m.repaidTryTotal;
    totalRemainingTry += m.remainingTryTotal;

    if (m.isClosed) {
      closedCount += 1;
    } else {
      openCount += 1;
      const prev = assetMap.get(debt.assetType);
      if (prev) {
        prev.openCount += 1;
        prev.totalQuantity = roundQuantity(prev.totalQuantity + m.quantity);
        prev.remainingQuantity = roundQuantity(prev.remainingQuantity + m.remainingQuantity);
        prev.remainingTryTotal = round2(prev.remainingTryTotal + m.remainingTryTotal);
      } else {
        assetMap.set(debt.assetType, {
          assetType: debt.assetType,
          label: DEBT_ASSET_LABELS[debt.assetType],
          unit: DEBT_ASSET_UNITS[debt.assetType],
          openCount: 1,
          totalQuantity: m.quantity,
          remainingQuantity: m.remainingQuantity,
          remainingTryTotal: m.remainingTryTotal,
        });
      }
    }
  }

  const openAssetBreakdown = Array.from(assetMap.values()).sort(
    (a, b) => b.remainingTryTotal - a.remainingTryTotal,
  );

  return {
    totalCount: debts.length,
    openCount,
    closedCount,
    totalBorrowedTry: round2(totalBorrowedTry),
    totalRepaidTry: round2(totalRepaidTry),
    totalRemainingTry: round2(totalRemainingTry),
    openAssetBreakdown,
  };
}

export interface DebtValidationInput {
  lenderName: string;
  purpose?: string;
  assetType: DebtAssetType;
  quantity: number;
  paidQuantity: number;
  conversionRate: number;
  date: string;
  notes?: string;
}

export function validateDebtInput(input: DebtValidationInput): string | null {
  const lender = input.lenderName.trim();
  if (!lender || lender.length > 80) {
    return 'Borç alınan kişi adı 1 ile 80 karakter arasında olmalıdır.';
  }
  if ((input.purpose ?? '').length > 80) {
    return 'Kullanım amacı en fazla 80 karakter olabilir.';
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 || input.quantity > 100_000_000) {
    return 'Miktar 0’dan büyük ve geçerli bir sayı olmalıdır.';
  }
  if (input.assetType !== 'TRY') {
    if (!Number.isFinite(input.conversionRate) || input.conversionRate <= 0 || input.conversionRate > 1_000_000) {
      return 'Bozdurma kuru 0’dan büyük geçerli bir TL tutarı olmalıdır.';
    }
  }
  if (!Number.isFinite(input.paidQuantity) || input.paidQuantity < 0 || input.paidQuantity > input.quantity) {
    return 'Ödenen miktar 0 ile toplam miktar arasında olmalıdır.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return 'Tarih YYYY-AA-GG formatında olmalıdır.';
  }
  if ((input.notes ?? '').length > 400) {
    return 'Not alanı en fazla 400 karakter olabilir.';
  }
  return null;
}

export function buildDebtsCsv(debts: DebtRecord[]): string {
  const headers = [
    'Tarih',
    'Kimden Alındı',
    'Amaç',
    'Varlık Türü',
    'Alınan Miktar',
    'Ödenen Miktar',
    'Kalan Miktar',
    'Bozdurma Kuru (TL)',
    'Bozdurulan Toplam (TL)',
    'Kalan Borç (TL)',
    'Durum',
    'Kapanış Tarihi',
    'Notlar',
  ];

  const rows = [...debts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((d) => {
      const m = computeDebtMetrics(d);
      return [
        d.date,
        d.lenderName,
        d.purpose,
        DEBT_ASSET_LABELS[d.assetType],
        `${m.quantity} ${DEBT_ASSET_UNITS[d.assetType]}`,
        `${m.paidQuantity} ${DEBT_ASSET_UNITS[d.assetType]}`,
        `${m.remainingQuantity} ${DEBT_ASSET_UNITS[d.assetType]}`,
        m.conversionRate.toFixed(2),
        m.convertedTryTotal.toFixed(2),
        m.remainingTryTotal.toFixed(2),
        m.isClosed ? 'Kapatıldı' : 'Açık',
        d.closedAt || '',
        d.notes,
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });

  return `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${rows.join('\n')}`;
}
