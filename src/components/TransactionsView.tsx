import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Edit3,
  FileImage,
  FileSpreadsheet,
  ListOrdered,
  Plus,
  ScanLine,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import {
  type Account,
  type AccountTrackingMode,
  type CurrencyCode,
  type DebtRecord,
  type Transaction,
} from '../types/finance';
import {
  computeCheckingSummary,
  computeCreditCardSummary,
  computeSavingsSummary,
  formatCurrency,
  getMonthKey,
} from '../utils/finance';
import { SavingsInterestCalculator } from './SavingsInterestCalculator';
import { AccountModeBar } from './AccountModeBar';
import { DebtTrackerSection } from './DebtTrackerSection';

interface TransactionsViewProps {
  profileName: string;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  trackingMode: AccountTrackingMode;
  onChangeTrackingMode: (mode: AccountTrackingMode) => void;
  transactions: Transaction[];
  accounts: Account[];
  debts: DebtRecord[];
  expenseCategories: string[];
  incomeCategories: string[];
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
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  onToggleBillStatus: (tx: Transaction) => void;
  onViewReceipt: (tx: Transaction) => void;
}

type FilterMode = 'all' | 'income' | 'expense' | 'recurring';

export function TransactionsView({
  profileName,
  selectedMonth,
  onChangeMonth,
  trackingMode,
  onChangeTrackingMode,
  transactions,
  accounts,
  debts,
  expenseCategories,
  incomeCategories,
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
  onEdit,
  onDelete,
  onToggleBillStatus,
  onViewReceipt,
}: TransactionsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(40);

  useEffect(() => {
    setVisibleLimit(40);
  }, [searchTerm, filterMode, categoryFilter, showAllMonths, trackingMode, selectedMonth]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const allCategories = [...incomeCategories, ...expenseCategories];

  const checkingAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'bank' || a.accountType === 'cash'),
    [accounts],
  );
  const cardAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'card'),
    [accounts],
  );
  const savingsAccounts = useMemo(
    () => accounts.filter((a) => a.accountType === 'savings'),
    [accounts],
  );

  const firstCheckingId = checkingAccounts[0]?.id;
  const firstCardId = cardAccounts[0]?.id;
  const firstSavingsId = savingsAccounts[0]?.id;

  const checkingSummary = useMemo(
    () => computeCheckingSummary(checkingAccounts, transactions, selectedMonth),
    [checkingAccounts, transactions, selectedMonth],
  );
  const cardSummary = useMemo(
    () => computeCreditCardSummary(cardAccounts, transactions, selectedMonth),
    [cardAccounts, transactions, selectedMonth],
  );
  const savingsSummary = useMemo(
    () => computeSavingsSummary(savingsAccounts, transactions, selectedMonth),
    [savingsAccounts, transactions, selectedMonth],
  );

  const scopedAccountIds = useMemo(() => {
    if (trackingMode === 'checking') return new Set(checkingAccounts.map((a) => a.id));
    if (trackingMode === 'card') return new Set(cardAccounts.map((a) => a.id));
    if (trackingMode === 'savings') return new Set(savingsAccounts.map((a) => a.id));
    return null;
  }, [trackingMode, checkingAccounts, cardAccounts, savingsAccounts]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLocaleLowerCase('tr-TR');
    return [...transactions]
      .filter((tx) => (scopedAccountIds ? scopedAccountIds.has(tx.accountId) : true))
      .filter((tx) => (showAllMonths ? true : getMonthKey(tx.date) === selectedMonth))
      .filter((tx) => {
        if (filterMode === 'income') return tx.type === 'income';
        if (filterMode === 'expense') return tx.type === 'expense';
        if (filterMode === 'recurring') return tx.isRecurring;
        return true;
      })
      .filter((tx) => (categoryFilter === 'all' ? true : tx.category === categoryFilter))
      .filter((tx) => {
        if (!q) return true;
        return (
          tx.title.toLocaleLowerCase('tr-TR').includes(q) ||
          tx.category.toLocaleLowerCase('tr-TR').includes(q) ||
          tx.notes.toLocaleLowerCase('tr-TR').includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, scopedAccountIds, showAllMonths, selectedMonth, filterMode, categoryFilter, searchTerm]);

  const visibleTransactions = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit],
  );

  const isSavings = trackingMode === 'savings';
  const isCard = trackingMode === 'card';
  const isDebts = trackingMode === 'debts';

  return (
    <div className="space-y-2.5">
      {/* Üst Bilgi Alanı */}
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
            htmlFor="tx-month-picker"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Dönem</span>
          </label>
          <input
            id="tx-month-picker"
            type="month"
            aria-label="Dönem seçin"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) {
                onChangeMonth(e.target.value);
                setShowAllMonths(false);
              }
            }}
            className="min-h-[34px] w-[134px] sm:w-auto px-2 sm:px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </section>

      {/* Hesap Türü Takip Sekmeleri */}
      <AccountModeBar
        trackingMode={trackingMode}
        onChangeTrackingMode={onChangeTrackingMode}
        savingsRate={savingsAccounts[0]?.interestRate ?? 31}
      />

      {/* Hızlı İşlem Butonları */}
      <section
        aria-label="Hızlı İşlemler"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs"
      >
        {isDebts ? (
          <>
            <button
              type="button"
              onClick={onAddDebt}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Borç Ekle</span>
            </button>

            <button
              type="button"
              onClick={() => onAddIncome(firstCheckingId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gelir Ekle</span>
            </button>

            <button
              type="button"
              onClick={onOpenOcr}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>Fatura Tara</span>
            </button>
          </>
        ) : trackingMode === 'savings' ? (
          <>
            <button
              type="button"
              onClick={() => onAddIncome(firstSavingsId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Para Ekle</span>
            </button>

            <button
              type="button"
              onClick={() => onAddExpense(firstSavingsId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Para Çek</span>
            </button>

            <button
              type="button"
              onClick={onOpenOcr}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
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
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Kart Harcaması</span>
            </button>

            <button
              type="button"
              onClick={() => onAddIncome(firstCardId)}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Kart Ödemesi</span>
            </button>

            <button
              type="button"
              onClick={onOpenCardStatement}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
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
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gelir Ekle</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onAddExpense(trackingMode === 'checking' ? firstCheckingId : undefined)
              }
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Gider Ekle</span>
            </button>

            <button
              type="button"
              onClick={onOpenOcr}
              className="min-h-[32px] px-1.5 sm:px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              <span>Fatura Tara</span>
            </button>
          </>
        )}
      </section>

      {isDebts ? (
        <DebtTrackerSection
          debts={debts}
          currency={currency}
          masked={masked}
          onAddDebt={onAddDebt}
          onEditDebt={onEditDebt}
          onSaveDebt={onSaveDebt}
          onDeleteDebt={onDeleteDebt}
        />
      ) : (
        <>
          {/* Kompakt Hesap Özeti Bantı */}
          {trackingMode === 'checking' && (
            <div className="grid grid-cols-3 gap-2">
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-sky-900 dark:text-sky-300 truncate">Vadesiz Bakiye</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(checkingSummary.currentBalance, currency, masked)}
                </p>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-emerald-900 dark:text-emerald-300 truncate">Gelen Gelir</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(checkingSummary.periodIncome, currency, masked)}
                </p>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-rose-900 dark:text-rose-300 truncate">Çıkan Gider</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">
                  {formatCurrency(checkingSummary.periodExpense, currency, masked)}
                </p>
              </div>
            </div>
          )}

          {trackingMode === 'card' && (
            <div className="grid grid-cols-3 gap-2">
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-amber-900 dark:text-amber-300 truncate">Güncel Borç</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(cardSummary.currentDebt, currency, masked)}
                </p>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-rose-900 dark:text-rose-300 truncate">Dönem Harcama</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">
                  {formatCurrency(cardSummary.periodSpend, currency, masked)}
                </p>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs">
                <p className="text-[10.5px] font-bold text-emerald-900 dark:text-emerald-300 truncate">Kart Ödemesi</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(cardSummary.periodPayments, currency, masked)}
                </p>
              </div>
            </div>
          )}

          {trackingMode === 'savings' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-slate-800 shadow-2xs">
                  <p className="text-[10.5px] font-bold text-teal-900 dark:text-teal-300 truncate">Birikim Bakiyesi</p>
                  <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatCurrency(savingsSummary.currentBalance, currency, masked)}
                  </p>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs">
                  <p className="text-[10.5px] font-bold text-emerald-900 dark:text-emerald-300 truncate">Eklenen Para</p>
                  <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(savingsSummary.periodDeposited, currency, masked)}
                  </p>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs">
                  <p className="text-[10.5px] font-bold text-rose-900 dark:text-rose-300 truncate">Çekilen Para</p>
                  <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5">
                    {formatCurrency(savingsSummary.periodWithdrawn, currency, masked)}
                  </p>
                </div>
              </div>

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

          {/* Arama ve Filtreleme Alanı (Kompakt & Aydınlık) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2 bg-teal-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Search className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Arama ve Filtreler
                </span>
              </div>
              <span className="text-xs font-bold text-teal-700 dark:text-teal-300 font-mono">
                {filtered.length} kayıt
              </span>
            </div>

            <div className="p-2.5 sm:p-3 space-y-2">
              <div className="flex flex-col md:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-teal-600 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <label htmlFor="tx-search" className="sr-only">
                    İşlemlerde ara
                  </label>
                  <input
                    id="tx-search"
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Başlık, kategori veya notlarda ara..."
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                  <label htmlFor="tx-cat-filter" className="sr-only">
                    Kategoriye göre filtrele
                  </label>
                  <select
                    id="tx-cat-filter"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="flex-1 sm:flex-initial min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <option value="all">Tüm Kategoriler</option>
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setShowAllMonths((v) => !v)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                      showAllMonths
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-indigo-50/60 dark:bg-slate-800 border-indigo-200 dark:border-slate-700 text-indigo-800 dark:text-slate-200 hover:bg-indigo-100/60'
                    }`}
                  >
                    {showAllMonths ? 'Tüm Aylar Açık' : 'Sadece Seçili Ay'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100/80 dark:bg-slate-800 rounded-xl">
                {(
                  [
                    {
                      id: 'all',
                      label: 'Tümü',
                      activeClass: 'bg-teal-600 text-white shadow-2xs',
                    },
                    {
                      id: 'expense',
                      label: isSavings ? 'Çekilen' : isCard ? 'Harcama' : 'Gider',
                      activeClass: 'bg-rose-600 text-white shadow-2xs',
                    },
                    {
                      id: 'income',
                      label: isSavings ? 'Eklenen' : isCard ? 'Ödeme' : 'Gelir',
                      activeClass: 'bg-emerald-600 text-white shadow-2xs',
                    },
                    {
                      id: 'recurring',
                      label: 'Sabit',
                      activeClass: 'bg-amber-500 text-white shadow-2xs',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilterMode(item.id)}
                    className={`min-h-[30px] px-1.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap ${
                      filterMode === item.id
                        ? item.activeClass
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* İşlem Listesi Paneli */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2 bg-slate-50/70 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-slate-700 text-white flex items-center justify-center shrink-0">
                  <ListOrdered className="w-3.5 h-3.5" />
                </span>
                <h2 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                  {isSavings
                    ? 'Birikim Para Giriş / Çıkış Geçmişi'
                    : isCard
                      ? 'Kredi Kartı Harcama & Ödeme Geçmişi'
                      : 'İşlem Geçmişi'}
                </h2>
              </div>

              {isCard && (
                <button
                  type="button"
                  onClick={onOpenCardStatement}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Ekstre Yükle</span>
                </button>
              )}
            </div>

            {filtered.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2.5">
                <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">
                  Seçili kriterlere uygun işlem bulunamadı.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleTransactions.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const acc = accountMap.get(tx.accountId);
                    const isSavingsTx = acc?.accountType === 'savings';
                    return (
                      <div
                        key={tx.id}
                        className="cv-auto px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                              isIncome
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-400'
                            }`}
                          >
                            {isIncome ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                                {tx.title}
                              </span>
                              {isSavingsTx && (
                                <span
                                  className={`text-[10.5px] font-bold ${
                                    isIncome
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  · {isIncome ? 'Eklenen Para' : 'Çekilen Para'}
                                </span>
                              )}
                              {tx.source === 'ocr' && (
                                <span className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400">
                                  · Ekstre / OCR
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                              <span className="font-mono">{tx.date}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-slate-700 dark:text-slate-300">{tx.category}</span>
                              <span aria-hidden="true">·</span>
                              <span>{acc?.name ?? 'Hesap'}</span>
                              {tx.notes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate max-w-[220px]">{tx.notes}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-9 sm:pl-0">
                          {tx.isRecurring && tx.type === 'expense' && (
                            <button
                              type="button"
                              onClick={() => onToggleBillStatus(tx)}
                              aria-label={`${tx.title} ödeme durumunu değiştir`}
                              className={`min-h-[30px] px-2 py-0.5 rounded-lg text-[10.5px] font-bold border flex items-center gap-1 whitespace-nowrap ${
                                tx.billStatus === 'paid'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {tx.billStatus === 'paid' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              <span>{tx.billStatus === 'paid' ? 'Ödendi' : 'Bekliyor'}</span>
                            </button>
                          )}

                          {tx.hasReceipt && (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(tx)}
                              aria-label={`${tx.title} dekontunu gör`}
                              className="min-h-[30px] px-2 py-0.5 rounded-lg border border-indigo-200 dark:border-slate-700 bg-indigo-50/70 dark:bg-slate-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1 whitespace-nowrap"
                            >
                              <FileImage className="w-3 h-3" />
                              <span>Dekont</span>
                            </button>
                          )}

                          <span
                            className={`text-xs sm:text-sm font-extrabold font-mono tabular-nums ${
                              isIncome
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {isIncome ? '+' : '-'}
                            {formatCurrency(tx.amount, currency, masked)}
                          </span>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              aria-label={`'${tx.title}' işlemini düzenle`}
                              className="min-h-[32px] min-w-[32px] rounded-lg text-slate-500 hover:text-indigo-700 dark:hover:text-slate-100 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-center"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(tx)}
                              aria-label={`'${tx.title}' işlemini sil`}
                              className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {filtered.length > visibleLimit && (
                  <div className="p-3 bg-slate-50/70 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 40)}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-700"
                    >
                      Daha Fazla Göster (Kalan: {filtered.length - visibleLimit})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
