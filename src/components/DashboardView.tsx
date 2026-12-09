import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  CreditCard,
  FileImage,
  FileSpreadsheet,
  Landmark,
  ListOrdered,
  PiggyBank,
  PieChart,
  Plus,
  ScanLine,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  Account,
  AccountTrackingMode,
  CurrencyCode,
  DebtRecord,
  MonthlySummary,
  Transaction,
} from '../types/finance';
import {
  computeAccountBalance,
  computeCategoryBreakdown,
  computeCheckingSummary,
  computeCreditCardSummary,
  computeDebtPortfolioSummary,
  computeSavingsSummary,
  formatCurrency,
  getMonthKey,
} from '../utils/finance';
import { CategoryDonutChart } from './Charts';
import { SavingsInterestCalculator } from './SavingsInterestCalculator';
import { AccountModeBar } from './AccountModeBar';
import { DebtTrackerSection } from './DebtTrackerSection';

interface DashboardViewProps {
  profileName: string;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  trackingMode: AccountTrackingMode;
  onChangeTrackingMode: (mode: AccountTrackingMode) => void;
  accounts: Account[];
  transactions: Transaction[];
  debts: DebtRecord[];
  summary: MonthlySummary;
  totalRemainingCash: number;
  currency: CurrencyCode;
  masked: boolean;
  onAddIncome: (defaultAccountId?: string) => void;
  onAddExpense: (defaultAccountId?: string) => void;
  onAddDebt: () => void;
  onEditDebt: (debt: DebtRecord) => void;
  onSaveDebt: (debt: DebtRecord) => Promise<void> | void;
  onDeleteDebt: (debtId: string) => Promise<void> | void;
  onOpenOcr: () => void;
  onOpenCardStatement: () => void;
  onApplySavingsInterest: (
    savingsAccountId: string,
    netAmount: number,
    days: number,
    annualRate: number,
  ) => Promise<void> | void;
  onToggleBillStatus: (tx: Transaction) => void;
  onViewReceipt: (tx: Transaction) => void;
  onNavigateTab: (tab: 'transactions' | 'reports' | 'settings') => void;
}

type ActivityTabMode = 'sheet' | 'income' | 'expense' | 'bills';

export function DashboardView({
  profileName,
  selectedMonth,
  onChangeMonth,
  trackingMode,
  onChangeTrackingMode,
  accounts,
  transactions,
  debts,
  summary,
  totalRemainingCash,
  currency,
  masked,
  onAddIncome,
  onAddExpense,
  onAddDebt,
  onEditDebt,
  onSaveDebt,
  onDeleteDebt,
  onOpenOcr,
  onOpenCardStatement,
  onApplySavingsInterest,
  onToggleBillStatus,
  onViewReceipt,
  onNavigateTab,
}: DashboardViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [activityTab, setActivityTab] = useState<ActivityTabMode>('sheet');
  const [incomeExpanded, setIncomeExpanded] = useState(false);
  const [expenseExpanded, setExpenseExpanded] = useState(false);

  const checkingAccounts = accounts.filter(
    (a) => a.accountType === 'bank' || a.accountType === 'cash',
  );
  const cardAccounts = accounts.filter((a) => a.accountType === 'card');
  const savingsAccounts = accounts.filter((a) => a.accountType === 'savings');

  const firstCheckingId = checkingAccounts[0]?.id;
  const firstCardId = cardAccounts[0]?.id;
  const firstSavingsId = savingsAccounts[0]?.id;

  const scopedAccountIds =
    trackingMode === 'checking'
      ? new Set(checkingAccounts.map((a) => a.id))
      : trackingMode === 'card'
        ? new Set(cardAccounts.map((a) => a.id))
        : trackingMode === 'savings'
          ? new Set(savingsAccounts.map((a) => a.id))
          : null;

  const scopedTransactions = scopedAccountIds
    ? transactions.filter((tx) => scopedAccountIds.has(tx.accountId))
    : transactions;

  const checkingSummary = computeCheckingSummary(checkingAccounts, transactions, selectedMonth);
  const cardSummary = computeCreditCardSummary(cardAccounts, transactions, selectedMonth);
  const savingsSummary = computeSavingsSummary(savingsAccounts, transactions, selectedMonth);
  const debtSummary = computeDebtPortfolioSummary(debts);

  const monthExpenseBreakdown = computeCategoryBreakdown(
    scopedTransactions,
    selectedMonth,
    'expense',
    true,
  );

  const monthTransactions = scopedTransactions.filter(
    (tx) => getMonthKey(tx.date) === selectedMonth,
  );

  const monthIncomes = monthTransactions
    .filter((tx) => tx.type === 'income')
    .filter((tx) => !selectedCategory || tx.category === selectedCategory);

  const monthExpenses = monthTransactions
    .filter((tx) => tx.type === 'expense')
    .filter((tx) => !selectedCategory || tx.category === selectedCategory);

  const monthRecurringBills = monthTransactions
    .filter((tx) => tx.type === 'expense' && tx.isRecurring)
    .filter((tx) => !selectedCategory || tx.category === selectedCategory)
    .sort((a, b) => (a.billStatus === 'pending' ? -1 : b.billStatus === 'pending' ? 1 : 0));

  const displayedIncomesTotal = monthIncomes.reduce(
    (s, t) => s + (t.billStatus === 'pending' ? 0 : t.amount),
    0,
  );
  const displayedExpensesTotal = monthExpenses.reduce(
    (s, t) => s + (t.billStatus === 'pending' ? 0 : t.amount),
    0,
  );

  const accountSummaryLine = (
    trackingMode === 'checking' ? checkingAccounts : accounts
  )
    .slice(0, 2)
    .map(
      (acc) =>
        `${acc.name}: ${formatCurrency(computeAccountBalance(acc, transactions), currency, masked)}`,
    )
    .join(' · ');

  const isSavings = trackingMode === 'savings';
  const isCard = trackingMode === 'card';
  const isDebts = trackingMode === 'debts';

  const incomeColLabel = isSavings
    ? 'EKLENEN PARA'
    : isCard
      ? 'KART ÖDEME / İADE'
      : 'GELİRLER';
  const expenseColLabel = isSavings
    ? 'ÇEKİLEN PARA'
    : isCard
      ? 'KART HARCAMALARI'
      : 'GİDERLER';
  const incomeTabLabel = isSavings
    ? 'Eklenen Para'
    : isCard
      ? 'Ödemeler'
      : 'Gelirler';
  const expenseTabLabel = isSavings
    ? 'Çekilen Para'
    : isCard
      ? 'Harcamalar'
      : 'Giderler';

  const renderTxRow = (tx: Transaction, compact = false) => {
    const isIncome = tx.type === 'income';
    return (
      <div
        key={tx.id}
        className={`${compact ? 'py-1.5 px-3' : 'py-2 px-3.5'} flex items-center justify-between gap-2.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {tx.title}
            </p>
            {tx.hasReceipt && (
              <button
                type="button"
                onClick={() => onViewReceipt(tx)}
                aria-label={`${tx.title} dekontunu görüntüle`}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5 shrink-0"
              >
                <FileImage className="w-3 h-3" />
                <span>Dekont</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {tx.category}
            {!compact ? ` · ${tx.date}` : ''}
            {tx.billStatus === 'pending' ? ' · Bekliyor' : ''}
          </p>
        </div>

        <span
          className={`text-xs sm:text-sm font-bold font-mono tabular-nums shrink-0 ${
            isIncome
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-rose-700 dark:text-rose-400'
          }`}
        >
          {formatCurrency(tx.amount, currency, masked)}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Üst Bilgi Alanı: Aydınlık & Kompakt */}
      <section
        aria-label="Takip Bilgisi ve Dönem"
        className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2 flex-nowrap"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="w-7 h-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Users className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 leading-none mb-0.5">
              Takip Edilen
            </p>
            <h1 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {profileName}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label
            htmlFor="dashboard-month-picker"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Dönem</span>
          </label>
          <input
            id="dashboard-month-picker"
            type="month"
            aria-label="Dönem seçin"
            value={selectedMonth}
            onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
            className="min-h-[34px] w-[134px] sm:w-auto px-2 sm:px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </section>

      {/* Hesap Takip Modu Seçici (5 Mod Tek Sıra) */}
      <AccountModeBar
        trackingMode={trackingMode}
        onChangeTrackingMode={(mode) => {
          onChangeTrackingMode(mode);
          setSelectedCategory(null);
        }}
        savingsRate={savingsAccounts[0]?.interestRate ?? 31}
      />

      {/* Hızlı İşlem Butonları (Tek Sıra Kompakt) */}
      <section
        aria-label="Hızlı İşlemler"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs"
      >
        {isDebts ? (
          <>
            <button
              type="button"
              onClick={onAddDebt}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Borç Ekle</span>
            </button>

            <button
              type="button"
              onClick={() => onAddIncome(firstCheckingId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gelir Ekle</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>Borç Raporu</span>
            </button>
          </>
        ) : trackingMode === 'savings' ? (
          <>
            <button
              type="button"
              onClick={() => onAddIncome(firstSavingsId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Para Ekle</span>
            </button>

            <button
              type="button"
              onClick={() => onAddExpense(firstSavingsId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Para Çek</span>
            </button>

            <button
              type="button"
              onClick={onOpenOcr}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              <span>Fatura Tara</span>
            </button>
          </>
        ) : trackingMode === 'card' ? (
          <>
            <button
              type="button"
              onClick={() => onAddExpense(firstCardId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Kart Harcaması</span>
            </button>

            <button
              type="button"
              onClick={() => onAddIncome(firstCardId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Kart Ödemesi</span>
            </button>

            <button
              type="button"
              onClick={onOpenCardStatement}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Ekstre Yükle</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                onAddIncome(trackingMode === 'checking' ? firstCheckingId : undefined)
              }
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gelir Ekle</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onAddExpense(trackingMode === 'checking' ? firstCheckingId : undefined)
              }
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gider Ekle</span>
            </button>

            <button
              type="button"
              onClick={onOpenOcr}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              <span>Fatura Tara</span>
            </button>
          </>
        )}
      </section>

      {/* Borç Takip Modu İçeriği */}
      {isDebts && (
        <DebtTrackerSection
          debts={debts}
          currency={currency}
          masked={masked}
          onAddDebt={onAddDebt}
          onEditDebt={onEditDebt}
          onSaveDebt={onSaveDebt}
          onDeleteDebt={onDeleteDebt}
        />
      )}

      {/* Temel Finansal Göstergeler (Daraltılmış & Aydınlık Kartlar) */}
      {trackingMode === 'all' && (
        <>
          <section aria-label="Temel Finansal Göstergeler" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300 truncate">
                    Kalan Para (Banka & Kasa)
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 items-center justify-center shrink-0">
                    <Landmark className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate sm:mt-0.5 sm:hidden">
                  {accountSummaryLine || `${accounts.length} hesap`}
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(totalRemainingCash, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {accountSummaryLine || `${accounts.length} hesap`}
                </p>
              </div>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">
                    Aylık Gelir
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                  Net: {summary.netBalance >= 0 ? '+' : ''}
                  {formatCurrency(summary.netBalance, currency, masked)}
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(summary.totalIncome, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  Net fark:{' '}
                  <span
                    className={`font-mono font-bold ${
                      summary.netBalance >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {summary.netBalance >= 0 ? '+' : ''}
                    {formatCurrency(summary.netBalance, currency, masked)}
                  </span>
                </p>
              </div>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-rose-900 dark:text-rose-300 truncate">
                    Aylık Gider
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                  {summary.pendingBillsCount > 0
                    ? `${summary.pendingBillsCount} bekleyen ödeme`
                    : `Tasarruf: %${summary.savingsRate.toFixed(1)}`}
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                  {formatCurrency(summary.totalExpense, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  {summary.pendingBillsCount > 0
                    ? `${summary.pendingBillsCount} bekleyen ödeme (${formatCurrency(summary.pendingBillsTotal, currency, masked)})`
                    : `Tasarruf oranı: %${summary.savingsRate.toFixed(1)}`}
                </p>
              </div>
            </div>
          </section>

          {debtSummary.openCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeTrackingMode('debts')}
              className="w-full px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-800/70 flex items-center justify-between gap-2 text-left hover:bg-amber-50 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Coins className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-bold text-amber-950 dark:text-amber-200 truncate">
                  Açık Borç Takibi ({debtSummary.openCount} kayıt)
                </span>
              </div>
              <span className="text-xs font-extrabold font-mono text-amber-800 dark:text-amber-300 shrink-0">
                {formatCurrency(debtSummary.totalRemainingTry, currency, masked)} →
              </span>
            </button>
          )}
        </>
      )}

      {trackingMode === 'checking' && (
        <section aria-label="Vadesiz Hesap Göstergeleri" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300 truncate">
                  Vadesiz Hesap Bakiyesi
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 items-center justify-center shrink-0">
                  <Wallet className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate sm:hidden">
                {checkingAccounts.map((a) => a.name).join(', ') || 'Vadesiz hesap'}
              </p>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(checkingSummary.currentBalance, currency, masked)}
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {checkingAccounts.map((a) => a.name).join(', ') || 'Vadesiz hesap'}
              </p>
            </div>
          </div>

          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">
                  Vadesiz Gelen Gelir
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                Net: {checkingSummary.netChange >= 0 ? '+' : ''}
                {formatCurrency(checkingSummary.netChange, currency, masked)}
              </p>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(checkingSummary.periodIncome, currency, masked)}
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Net akış: {checkingSummary.netChange >= 0 ? '+' : ''}
                {formatCurrency(checkingSummary.netChange, currency, masked)}
              </p>
            </div>
          </div>

          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-rose-900 dark:text-rose-300 truncate">
                  Vadesiz Çıkan Gider
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                {checkingSummary.transactionCount} hareket
              </p>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                {formatCurrency(checkingSummary.periodExpense, currency, masked)}
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {checkingSummary.transactionCount} vadesiz hareket
              </p>
            </div>
          </div>
        </section>
      )}

      {trackingMode === 'card' && (
        <section aria-label="Kredi Kartı Göstergeleri" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 truncate">
                  Güncel Kart Borcu
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 items-center justify-center shrink-0">
                  <CreditCard className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate sm:hidden">
                {cardAccounts.map((a) => a.name).join(', ') || 'Kredi Kartı'}
              </p>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(cardSummary.currentDebt, currency, masked)}
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {cardAccounts.map((a) => a.name).join(', ') || 'Kredi Kartı'}
              </p>
            </div>
          </div>

          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-rose-900 dark:text-rose-300 truncate">
                  Dönem Kart Harcaması
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                {cardSummary.transactionCount} kart hareketi
              </p>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                {formatCurrency(cardSummary.periodSpend, currency, masked)}
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {cardSummary.transactionCount} kart hareketi
              </p>
            </div>
          </div>

          <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:justify-between">
                <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">
                  Yapılan Kart Ödemesi
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenCardStatement}
                className="sm:hidden text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>Ekstre Yükle</span>
              </button>
            </div>
            <div className="text-right sm:text-left shrink-0 sm:mt-1">
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(cardSummary.periodPayments, currency, masked)}
              </p>
              <button
                type="button"
                onClick={onOpenCardStatement}
                className="hidden sm:inline-flex text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline items-center gap-1 mt-0.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Ekstre Yükle (PDF / Görsel / CSV)</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {trackingMode === 'savings' && (
        <>
          <section aria-label="Birikim Hesabı Göstergeleri" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-teal-900 dark:text-teal-300 truncate">
                    Birikim Bakiyesi
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400 items-center justify-center shrink-0">
                    <PiggyBank className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                  Yıllık oran: %{savingsAccounts[0]?.interestRate ?? 31}
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(savingsSummary.currentBalance, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Yıllık oran: %{savingsAccounts[0]?.interestRate ?? 31} (Günlük Faiz)
                </p>
              </div>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">
                    Eklenen Para
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                  Net: {savingsSummary.netChange >= 0 ? '+' : ''}
                  {formatCurrency(savingsSummary.netChange, currency, masked)}
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(savingsSummary.periodDeposited, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  Net artış: {savingsSummary.netChange >= 0 ? '+' : ''}
                  {formatCurrency(savingsSummary.netChange, currency, masked)}
                </p>
              </div>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:justify-between">
                  <span className="text-[11px] font-bold text-rose-900 dark:text-rose-300 truncate">
                    Çekilen Para
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">
                  {savingsSummary.transactionCount} hareket
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                  {formatCurrency(savingsSummary.periodWithdrawn, currency, masked)}
                </p>
                <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  {savingsSummary.transactionCount} birikim hareketi
                </p>
              </div>
            </div>
          </section>

          <SavingsInterestCalculator
            savingsBalance={savingsSummary.currentBalance}
            defaultRate={savingsAccounts[0]?.interestRate ?? 31}
            currency={currency}
            masked={masked}
            onApplyInterest={
              firstSavingsId
                ? (netAmount, days, annualRate) =>
                    onApplySavingsInterest(firstSavingsId, netAmount, days, annualRate)
                : undefined
            }
          />
        </>
      )}

      {/* Kategori Analizi & Aylık Hareket Dökümü (Borçlar dışındaki modlarda gösterilir) */}
      {!isDebts && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2.5 bg-violet-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                  <PieChart className="w-3.5 h-3.5" />
                </span>
                <div>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                    Kategori Dağılımı
                  </h2>
                  <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                    Filtrelemek için kategoriye dokunun
                  </p>
                </div>
              </div>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="text-xs font-bold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap"
                >
                  Temizle
                </button>
              )}
            </div>

            <div className="p-3 sm:p-4">
              <CategoryDonutChart
                items={monthExpenseBreakdown}
                currency={currency}
                masked={masked}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
              />
            </div>
          </section>

          <section
            aria-label="Aylık Hareket Dökümü"
            className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs"
          >
            <div className="px-3.5 py-2.5 bg-teal-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <ListOrdered className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {isSavings
                        ? 'Birikim Hareketleri'
                        : isCard
                          ? 'Kart Hareketleri'
                          : 'Aylık Hareket Dökümü'}
                    </h2>
                    <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {isSavings
                        ? 'Birikim hesabına eklenen ve çekilen tutarlar'
                        : isCard
                          ? 'Kredi kartı harcama ve ödeme kayıtları'
                          : 'Dönem içi gelir, gider ve fatura hareketleri'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateTab('transactions')}
                  className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Düzenle / Tümünü Gör
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Hareket dökümü sekmeleri"
                className={`grid ${
                  !isSavings && !isCard ? 'grid-cols-4' : 'grid-cols-3'
                } gap-1 w-full p-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityTab === 'sheet'}
                  aria-label={`${
                    isSavings ? 'Eklenen & Çekilen' : isCard ? 'Harcama & Ödeme' : 'Gelir & Gider'
                  } (${monthIncomes.length + monthExpenses.length})`}
                  onClick={() => setActivityTab('sheet')}
                  className={`min-h-[30px] px-1 sm:px-2 py-1 rounded-lg text-[10.5px] sm:text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center ${
                    activityTab === 'sheet'
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span className="sm:hidden">
                    Tümü ({monthIncomes.length + monthExpenses.length})
                  </span>
                  <span className="hidden sm:inline">
                    {isSavings
                      ? 'Eklenen & Çekilen'
                      : isCard
                        ? 'Harcama & Ödeme'
                        : 'Gelir & Gider'}{' '}
                    ({monthIncomes.length + monthExpenses.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityTab === 'income'}
                  onClick={() => setActivityTab('income')}
                  className={`min-h-[30px] px-1 sm:px-2 py-1 rounded-lg text-[10.5px] sm:text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center ${
                    activityTab === 'income'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {incomeTabLabel} ({monthIncomes.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityTab === 'expense'}
                  onClick={() => setActivityTab('expense')}
                  className={`min-h-[30px] px-1 sm:px-2 py-1 rounded-lg text-[10.5px] sm:text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center ${
                    activityTab === 'expense'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {expenseTabLabel} ({monthExpenses.length})
                </button>
                {!isSavings && !isCard && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activityTab === 'bills'}
                    onClick={() => setActivityTab('bills')}
                    className={`min-h-[30px] px-1 sm:px-2 py-1 rounded-lg text-[10.5px] sm:text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center ${
                      activityTab === 'bills'
                        ? 'bg-amber-500 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Faturalar ({monthRecurringBills.length})
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 sm:p-3.5 space-y-2.5">
              {selectedCategory && (
                <div className="px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-violet-900 dark:text-violet-200">
                    Filtre: {selectedCategory}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="font-bold text-violet-700 dark:text-violet-300 hover:underline"
                  >
                    Filtreyi Kaldır
                  </button>
                </div>
              )}

              {activityTab === 'sheet' && (
                <>
                  {monthIncomes.length === 0 && monthExpenses.length === 0 ? (
                    <div className="py-8 text-center space-y-2.5">
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        {isCard
                          ? 'Bu kredi kartı için henüz ekstre veya harcama kaydı yok.'
                          : isSavings
                            ? 'Birikim hesabında henüz para ekleme veya çekme kaydı yok.'
                            : 'Bu dönem için henüz kayıt bulunmuyor.'}
                      </p>
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        {isCard ? (
                          <>
                            <button
                              type="button"
                              onClick={onOpenCardStatement}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>Ekstre Yükle</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddExpense(firstCardId)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                            >
                              + Kart Harcaması
                            </button>
                          </>
                        ) : isSavings ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onAddIncome(firstSavingsId)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                            >
                              + Para Ekle
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddExpense(firstSavingsId)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                            >
                              - Para Çek
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onAddIncome(trackingMode === 'checking' ? firstCheckingId : undefined)
                              }
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                            >
                              + Gelir Ekle
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onAddExpense(trackingMode === 'checking' ? firstCheckingId : undefined)
                              }
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                            >
                              + Gider Ekle
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
                      {/* Açılır-Kapanır GELİRLER Kutusu (Varsayılan Kapalı) */}
                      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 overflow-hidden bg-white dark:bg-slate-900">
                        <button
                          type="button"
                          aria-expanded={incomeExpanded}
                          onClick={() => setIncomeExpanded((prev) => !prev)}
                          className="w-full px-3 py-2 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 flex items-center justify-between gap-2 text-left transition-colors"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {incomeExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            )}
                            <span className="text-xs font-extrabold tracking-wide text-emerald-900 dark:text-emerald-300 truncate">
                              {incomeColLabel} ({monthIncomes.length})
                            </span>
                          </div>
                          <span className="text-xs font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                            {formatCurrency(displayedIncomesTotal, currency, masked)}
                          </span>
                        </button>

                        {incomeExpanded && (
                          <div className="border-t border-emerald-100 dark:border-emerald-900/60">
                            {monthIncomes.length === 0 ? (
                              <p className="py-5 px-3 text-xs text-slate-400 text-center">Kayıt yok</p>
                            ) : (
                              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {monthIncomes.map((tx) => renderTxRow(tx, true))}
                              </div>
                            )}
                            <div className="px-3 py-1.5 bg-emerald-50/40 dark:bg-emerald-950/30 border-t border-emerald-100 dark:border-emerald-900/60 flex items-center justify-between text-xs font-bold">
                              <span className="text-emerald-900 dark:text-emerald-300">
                                Toplam {incomeTabLabel}
                              </span>
                              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(displayedIncomesTotal, currency, masked)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Açılır-Kapanır GİDERLER Kutusu (Varsayılan Kapalı) */}
                      <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 overflow-hidden bg-white dark:bg-slate-900">
                        <button
                          type="button"
                          aria-expanded={expenseExpanded}
                          onClick={() => setExpenseExpanded((prev) => !prev)}
                          className="w-full px-3 py-2 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-between gap-2 text-left transition-colors"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {expenseExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                            )}
                            <span className="text-xs font-extrabold tracking-wide text-rose-900 dark:text-rose-300 truncate">
                              {expenseColLabel} ({monthExpenses.length})
                            </span>
                          </div>
                          <span className="text-xs font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
                            {formatCurrency(displayedExpensesTotal, currency, masked)}
                          </span>
                        </button>

                        {expenseExpanded && (
                          <div className="border-t border-rose-100 dark:border-rose-900/60">
                            {monthExpenses.length === 0 ? (
                              <p className="py-5 px-3 text-xs text-slate-400 text-center">Kayıt yok</p>
                            ) : (
                              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {monthExpenses.map((tx) => renderTxRow(tx, true))}
                              </div>
                            )}
                            <div className="px-3 py-1.5 bg-rose-50/40 dark:bg-rose-950/30 border-t border-rose-100 dark:border-rose-900/60 flex items-center justify-between text-xs font-bold">
                              <span className="text-rose-900 dark:text-rose-300">
                                Toplam {expenseTabLabel}
                              </span>
                              <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                                {formatCurrency(displayedExpensesTotal, currency, masked)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {(monthIncomes.length > 0 || monthExpenses.length > 0) && (
                    <div className="px-3.5 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-700/80 flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                        {isSavings
                          ? 'Dönem Net Birikim Farkı (Eklenen − Çekilen)'
                          : isCard
                            ? 'Dönem Net Kart Farkı (Ödeme − Harcama)'
                            : 'Dönem Sonu Kalan (Gelir − Gider)'}
                      </span>
                      <span className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-amber-950 dark:text-amber-200 shrink-0">
                        {formatCurrency(displayedIncomesTotal - displayedExpensesTotal, currency, masked)}
                      </span>
                    </div>
                  )}
                </>
              )}

              {activityTab === 'income' && (
                monthIncomes.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    Bu dönem için {incomeTabLabel.toLocaleLowerCase('tr-TR')} kaydı bulunmuyor.
                  </p>
                ) : (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {monthIncomes.map((tx) => renderTxRow(tx, false))}
                  </div>
                )
              )}

              {activityTab === 'expense' && (
                monthExpenses.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    Bu dönem için {expenseTabLabel.toLocaleLowerCase('tr-TR')} kaydı bulunmuyor.
                  </p>
                ) : (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {monthExpenses.map((tx) => renderTxRow(tx, false))}
                  </div>
                )
              )}

              {activityTab === 'bills' && (
                monthRecurringBills.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    Bu ay için sabit ödeme kalemi eklenmemiş.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {monthRecurringBills.map((bill) => {
                      const isPaid = bill.billStatus === 'paid';
                      return (
                        <div key={bill.id} className="py-2 px-3 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {bill.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {bill.category} · {bill.date}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatCurrency(bill.amount, currency, masked)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onToggleBillStatus(bill)}
                              aria-label={`${bill.title} ödeme durumunu değiştir`}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition-colors whitespace-nowrap ${
                                isPaid
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isPaid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                              <span>{isPaid ? 'Ödendi' : 'Bekliyor'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
