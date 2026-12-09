import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Coins,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  ListOrdered,
  PieChart,
  Users,
} from 'lucide-react';
import {
  DEBT_ASSET_LABELS,
  type Account,
  type AccountTrackingMode,
  type CurrencyCode,
  type DebtRecord,
  type Transaction,
} from '../types/finance';
import {
  computeCategoryBreakdown,
  computeDebtMetrics,
  computeDebtPortfolioSummary,
  computeMonthlySummary,
  computeTotalRemainingBalance,
  computeYearlyReport,
  formatAssetQuantity,
  formatCurrency,
  formatMonthLabel,
  getMonthKey,
} from '../utils/finance';
import { downloadCsvReport, downloadDebtsCsvReport, downloadPdfReport } from '../utils/export';
import { CashflowBarChart, CategoryDonutChart } from './Charts';
import { AccountModeBar } from './AccountModeBar';

interface ReportsViewProps {
  profileName: string;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  trackingMode: AccountTrackingMode;
  onChangeTrackingMode: (mode: AccountTrackingMode) => void;
  accounts: Account[];
  transactions: Transaction[];
  debts: DebtRecord[];
  currency: CurrencyCode;
  masked: boolean;
}

export function ReportsView({
  profileName,
  selectedMonth,
  onChangeMonth,
  trackingMode,
  onChangeTrackingMode,
  accounts,
  transactions,
  debts,
  currency,
  masked,
}: ReportsViewProps) {
  const [periodMode, setPeriodMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<number>(() => Number(selectedMonth.slice(0, 4)) || 2026);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const isDebts = trackingMode === 'debts';

  const scopedAccounts = useMemo(() => {
    if (trackingMode === 'checking') {
      return accounts.filter((a) => a.accountType === 'bank' || a.accountType === 'cash');
    }
    if (trackingMode === 'card') {
      return accounts.filter((a) => a.accountType === 'card');
    }
    if (trackingMode === 'savings') {
      return accounts.filter((a) => a.accountType === 'savings');
    }
    return accounts;
  }, [accounts, trackingMode]);

  const scopedTransactions = useMemo(() => {
    if (trackingMode === 'all' || trackingMode === 'debts') return transactions;
    const ids = new Set(scopedAccounts.map((a) => a.id));
    return transactions.filter((t) => ids.has(t.accountId));
  }, [transactions, scopedAccounts, trackingMode]);

  const debtSummary = useMemo(() => computeDebtPortfolioSummary(debts), [debts]);

  const totalCash = useMemo(
    () => computeTotalRemainingBalance(scopedAccounts, scopedTransactions),
    [scopedAccounts, scopedTransactions],
  );

  const monthlySummary = useMemo(
    () => computeMonthlySummary(scopedTransactions, selectedMonth),
    [scopedTransactions, selectedMonth],
  );

  const monthlyCategories = useMemo(
    () => computeCategoryBreakdown(scopedTransactions, selectedMonth, 'expense', true),
    [scopedTransactions, selectedMonth],
  );

  const monthlyTransactions = useMemo(
    () => scopedTransactions.filter((t) => getMonthKey(t.date) === selectedMonth),
    [scopedTransactions, selectedMonth],
  );

  const yearlyReport = useMemo(
    () => computeYearlyReport(scopedTransactions, selectedYear),
    [scopedTransactions, selectedYear],
  );

  const yearlyTransactions = useMemo(
    () => scopedTransactions.filter((t) => t.date.startsWith(`${selectedYear}-`)),
    [scopedTransactions, selectedYear],
  );

  const activeTransactions = periodMode === 'monthly' ? monthlyTransactions : yearlyTransactions;
  const activeCategories = periodMode === 'monthly' ? monthlyCategories : yearlyReport.topCategories;

  const safeSlug = profileName
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'profil';

  const handleExportCsv = () => {
    if (isDebts) {
      downloadDebtsCsvReport(debts, `nakitizi-${safeSlug}-borclar.csv`);
      setExportStatus(`Borç raporu CSV olarak indirildi (${debts.length} kayıt).`);
      return;
    }
    const label = periodMode === 'monthly' ? selectedMonth : String(selectedYear);
    downloadCsvReport(activeTransactions, accounts, currency, `nakitizi-${safeSlug}-${label}.csv`);
    setExportStatus(`CSV dosyası indirildi (${activeTransactions.length} işlem).`);
  };

  const handleExportPdf = async () => {
    const isMonthly = periodMode === 'monthly';
    const title = isDebts
      ? `${profileName} · Borç Takip Özeti`
      : isMonthly
        ? `${profileName} · ${formatMonthLabel(selectedMonth)}`
        : `${profileName} · ${selectedYear} Yıllık`;
    const subtitle = isDebts
      ? 'Altın, Döviz & TL Borç Takip Raporu'
      : isMonthly
        ? 'Aylık Gelir & Gider Raporu'
        : '12 Aylık Yıllık Finansal Rapor';

    await downloadPdfReport(
      title,
      subtitle,
      isDebts
        ? {
            totalIncome: debtSummary.totalRepaidTry,
            totalExpense: debtSummary.totalRemainingTry,
            netBalance: debtSummary.totalBorrowedTry,
            remainingCash: totalCash,
          }
        : {
            totalIncome: isMonthly ? monthlySummary.totalIncome : yearlyReport.totalIncome,
            totalExpense: isMonthly ? monthlySummary.totalExpense : yearlyReport.totalExpense,
            netBalance: isMonthly ? monthlySummary.netBalance : yearlyReport.netSavings,
            remainingCash: totalCash,
          },
      activeCategories,
      activeTransactions,
      accounts,
      currency,
      `nakitizi-${safeSlug}-${isDebts ? 'borclar' : isMonthly ? selectedMonth : selectedYear}.pdf`,
    );
    setExportStatus('PDF raporu oluşturuldu ve indirildi.');
  };

  return (
    <div className="space-y-2.5">
      {/* Üst Bilgi Alanı */}
      <section
        aria-label="Takip Bilgisi ve Rapor Dönemi"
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
            htmlFor={periodMode === 'monthly' ? 'report-month-input' : 'report-year-select'}
            className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>{periodMode === 'monthly' ? 'Dönem' : 'Yıl'}</span>
          </label>
          {periodMode === 'monthly' ? (
            <input
              id="report-month-input"
              type="month"
              aria-label="Rapor ayı seçin"
              value={selectedMonth}
              onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
              className="min-h-[34px] w-[134px] sm:w-auto px-2 sm:px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          ) : (
            <select
              id="report-year-select"
              aria-label="Rapor yılı seçin"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {[2024, 2025, 2026, 2027].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Hesap Türü Takip Sekmeleri */}
      <AccountModeBar
        trackingMode={trackingMode}
        onChangeTrackingMode={onChangeTrackingMode}
        savingsRate={accounts.find((a) => a.accountType === 'savings')?.interestRate ?? 31}
      />

      {/* Rapor Modu & Dışa Aktarma Çubuğu */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => setPeriodMode('monthly')}
          className={`min-h-[34px] px-2 py-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap border ${
            periodMode === 'monthly'
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-indigo-50'
          }`}
        >
          Aylık
        </button>

        <button
          type="button"
          onClick={() => setPeriodMode('yearly')}
          className={`min-h-[34px] px-2 py-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap border ${
            periodMode === 'yearly'
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-indigo-50'
          }`}
        >
          Yıllık
        </button>

        <button
          type="button"
          onClick={handleExportCsv}
          className="min-h-[34px] px-2 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          <span>CSV</span>
        </button>

        <button
          type="button"
          onClick={handleExportPdf}
          className="min-h-[34px] px-2 py-1 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>PDF</span>
        </button>
      </div>

      {exportStatus && (
        <div
          role="status"
          className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{exportStatus}</span>
        </div>
      )}

      {isDebts ? (
        <div className="space-y-2.5">
          {/* Borç Raporu KPI Kartları */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300">
                  Kalan Açık Borç ({debtSummary.openCount})
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-600 items-center justify-center">
                  <Coins className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 sm:mt-1">
                {formatCurrency(debtSummary.totalRemainingTry, currency, masked)}
              </p>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300">
                Bozdurulan Toplam TL
              </span>
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400 sm:mt-1">
                {formatCurrency(debtSummary.totalBorrowedTry, currency, masked)}
              </p>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300">
                Ödenen ({debtSummary.closedCount} Kapalı)
              </span>
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 sm:mt-1">
                {formatCurrency(debtSummary.totalRepaidTry, currency, masked)}
              </p>
            </div>
          </div>

          {/* Borç Detay Rapor Tablosu */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2.5 bg-amber-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Coins className="w-3.5 h-3.5" />
              </span>
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Altın & Döviz Borç Rapor Tablosu
              </h2>
            </div>

            {debts.length === 0 ? (
              <p className="py-8 text-center text-xs sm:text-sm text-slate-500">
                Henüz borç kaydı bulunmuyor.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-950 text-[11px] font-bold text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 px-3">Kimden</th>
                      <th className="py-2 px-3">Varlık</th>
                      <th className="py-2 px-3 text-right">Alınan</th>
                      <th className="py-2 px-3 text-right">Bozdurma TL</th>
                      <th className="py-2 px-3 text-right">Kalan</th>
                      <th className="py-2 px-3 text-right">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {debts.map((d) => {
                      const m = computeDebtMetrics(d);
                      return (
                        <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                            {d.lenderName}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                            {DEBT_ASSET_LABELS[d.assetType]}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {formatAssetQuantity(m.quantity, d.assetType)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {formatCurrency(m.convertedTryTotal, currency, masked)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-amber-700 dark:text-amber-300">
                            {m.isClosed ? '0' : formatAssetQuantity(m.remainingQuantity, d.assetType)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                m.isClosed
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {m.isClosed ? 'Kapatıldı' : 'Açık'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Dönem Özet Kartları (Kompakt & Aydınlık) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">
                  {periodMode === 'monthly' ? 'Aylık Toplam Gelir' : `${selectedYear} Toplam Gelir`}
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 sm:mt-1 shrink-0">
                {formatCurrency(
                  periodMode === 'monthly' ? monthlySummary.totalIncome : yearlyReport.totalIncome,
                  currency,
                  masked,
                )}
              </p>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-[11px] font-bold text-rose-900 dark:text-rose-300 truncate">
                  {periodMode === 'monthly' ? 'Aylık Toplam Gider' : `${selectedYear} Toplam Gider`}
                </span>
                <span className="hidden sm:flex w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 sm:mt-1 shrink-0">
                {formatCurrency(
                  periodMode === 'monthly' ? monthlySummary.totalExpense : yearlyReport.totalExpense,
                  currency,
                  masked,
                )}
              </p>
            </div>

            <div className="px-3 py-2 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300 truncate">
                    Net Fark & Tasarruf
                  </span>
                  <span className="hidden sm:flex w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 items-center justify-center shrink-0">
                    <Landmark className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[10.5px] text-sky-700 dark:text-sky-300 font-bold sm:hidden">
                  %{(periodMode === 'monthly' ? monthlySummary.savingsRate : yearlyReport.savingsRate).toFixed(1)} tasarruf
                </p>
              </div>
              <div className="text-right sm:text-left shrink-0 sm:mt-1">
                <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(
                    periodMode === 'monthly' ? monthlySummary.netBalance : yearlyReport.netSavings,
                    currency,
                    masked,
                  )}
                </p>
                <p className="hidden sm:block text-[11px] text-sky-700 dark:text-sky-300 font-bold mt-0.5">
                  %
                  {(periodMode === 'monthly'
                    ? monthlySummary.savingsRate
                    : yearlyReport.savingsRate
                  ).toFixed(1)}{' '}
                  tasarruf oranı
                </p>
              </div>
            </div>
          </div>

          {/* Yıllık 12 Aylık Grafik & Tablo */}
          {periodMode === 'yearly' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
              <section className="xl:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
                <div className="px-3.5 py-2.5 bg-indigo-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <BarChart3 className="w-3.5 h-3.5" />
                  </span>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                    {selectedYear} Yılı Gelir ve Gider Grafiği
                  </h2>
                </div>
                <div className="p-3 sm:p-4">
                  <CashflowBarChart months={yearlyReport.months} currency={currency} masked={masked} />
                </div>
              </section>

              <section className="xl:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
                <div className="px-3.5 py-2.5 bg-teal-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <ListOrdered className="w-3.5 h-3.5" />
                  </span>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                    Aylara Göre Detaylı Tablo
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 dark:bg-slate-950 text-[11px] font-bold text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 px-3">Ay</th>
                        <th className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400">Gelir</th>
                        <th className="py-2 px-3 text-right text-rose-700 dark:text-rose-400">Gider</th>
                        <th className="py-2 px-3 text-right text-sky-900 dark:text-sky-300">Net Bakiye</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {yearlyReport.months.map((m) => (
                        <tr key={m.monthKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">
                            {formatMonthLabel(m.monthKey)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(m.income, currency, masked)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                            {formatCurrency(m.expense, currency, masked)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                              m.net >= 0
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {formatCurrency(m.net, currency, masked)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* Kategori Dağılımı */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2.5 bg-violet-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                <PieChart className="w-3.5 h-3.5" />
              </span>
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {periodMode === 'monthly'
                  ? `${formatMonthLabel(selectedMonth)} Kategori Dağılımı`
                  : `${selectedYear} Yılı Kategori Dağılımı`}
              </h2>
            </div>
            <div className="p-3 sm:p-4">
              <CategoryDonutChart
                items={activeCategories}
                currency={currency}
                masked={masked}
                selectedCategory={null}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
