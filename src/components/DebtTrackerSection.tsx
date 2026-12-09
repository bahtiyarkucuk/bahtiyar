import { useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  DEBT_ASSET_LABELS,
  DEBT_ASSET_UNITS,
  type CurrencyCode,
  type DebtRecord,
} from '../types/finance';
import {
  computeDebtMetrics,
  computeDebtPortfolioSummary,
  formatAssetQuantity,
  formatCurrency,
  roundQuantity,
} from '../utils/finance';

interface DebtTrackerSectionProps {
  debts: DebtRecord[];
  currency: CurrencyCode;
  masked: boolean;
  onAddDebt: () => void;
  onEditDebt: (debt: DebtRecord) => void;
  onSaveDebt: (debt: DebtRecord) => Promise<void> | void;
  onDeleteDebt: (debtId: string) => Promise<void> | void;
}

type DebtFilter = 'open' | 'closed' | 'all';

export function DebtTrackerSection({
  debts,
  currency,
  masked,
  onAddDebt,
  onEditDebt,
  onSaveDebt,
  onDeleteDebt,
}: DebtTrackerSectionProps) {
  const [filter, setFilter] = useState<DebtFilter>('open');
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmountInput, setPayAmountInput] = useState<string>('');

  const summary = computeDebtPortfolioSummary(debts);

  const visibleDebts = [...debts]
    .filter((d) => {
      if (filter === 'open') return d.status === 'open';
      if (filter === 'closed') return d.status === 'closed';
      return true;
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return b.date.localeCompare(a.date);
    });

  const handleCloseDebt = async (debt: DebtRecord) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    await onSaveDebt({
      ...debt,
      paidQuantity: debt.quantity,
      status: 'closed',
      closedAt: todayIso,
    });
  };

  const handleReopenDebt = async (debt: DebtRecord) => {
    await onSaveDebt({
      ...debt,
      paidQuantity: Math.min(debt.paidQuantity, Math.max(0, debt.quantity - 1)),
      status: 'open',
      closedAt: '',
    });
  };

  const handlePartialPay = async (debt: DebtRecord) => {
    const addQty = roundQuantity(Number(payAmountInput.replace(',', '.')));
    if (!Number.isFinite(addQty) || addQty <= 0) return;
    const nextPaid = roundQuantity(Math.min(debt.quantity, debt.paidQuantity + addQty));
    const isNowClosed = nextPaid >= debt.quantity;
    const todayIso = new Date().toISOString().slice(0, 10);
    await onSaveDebt({
      ...debt,
      paidQuantity: nextPaid,
      status: isNowClosed ? 'closed' : 'open',
      closedAt: isNowClosed ? todayIso : '',
    });
    setPayingId(null);
    setPayAmountInput('');
  };

  return (
    <div className="space-y-2.5">
      {/* Kompakt Borç Özeti Kartları */}
      <section aria-label="Borç Takip Özeti" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 truncate">
              Kalan Açık Borç ({summary.openCount})
            </span>
            <span className="hidden sm:flex w-6 h-6 rounded-lg bg-amber-500 text-white items-center justify-center shrink-0">
              <Coins className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-right sm:text-left sm:mt-1 shrink-0">
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatCurrency(summary.totalRemainingTry, currency, masked)}
            </p>
          </div>
        </div>

        <div className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold text-sky-800 dark:text-sky-300 truncate">
              Bozdurulan Toplam TL
            </span>
          </div>
          <div className="text-right sm:text-left sm:mt-1 shrink-0">
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400">
              {formatCurrency(summary.totalBorrowedTry, currency, masked)}
            </p>
          </div>
        </div>

        <div className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between sm:block gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 truncate">
              Ödenen ({summary.closedCount} Kapalı)
            </span>
          </div>
          <div className="text-right sm:text-left sm:mt-1 shrink-0">
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(summary.totalRepaidTry, currency, masked)}
            </p>
          </div>
        </div>
      </section>

      {/* Varlık Türüne Göre Açık Borç Özeti (Altın / Döviz) */}
      {summary.openAssetBreakdown.length > 0 && (
        <section
          aria-label="Varlık Bazlı Açık Borçlar"
          className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Açık Altın / Döviz Dağılımı
            </h3>
            <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300">
              {summary.openCount} açık kayıt
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {summary.openAssetBreakdown.map((item) => (
              <div
                key={item.assetType}
                className="px-2.5 py-2 rounded-xl bg-amber-50/50 dark:bg-slate-950 border border-amber-200/70 dark:border-slate-800"
              >
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">
                  {item.label}
                </p>
                <p className="text-sm font-extrabold font-mono tabular-nums text-amber-900 dark:text-amber-300 mt-0.5">
                  {formatAssetQuantity(item.remainingQuantity, item.assetType)}
                </p>
                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  Karşılık: {formatCurrency(item.remainingTryTotal, currency, masked)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Borç Listesi Paneli */}
      <section
        aria-label="Borç Takip Listesi"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs"
      >
        <div className="px-3.5 py-2.5 bg-amber-50/50 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Borç Kayıtları & Geri Ödeme
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kimden ne kadar altın/döviz alındı, bozdurma TL değeri ve kapatma durumu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'open', label: `Açık (${summary.openCount})` },
                  { id: 'closed', label: `Kapalı (${summary.closedCount})` },
                  { id: 'all', label: `Tümü (${summary.totalCount})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`min-h-[28px] px-2 py-0.5 rounded-md text-[10.5px] font-bold whitespace-nowrap transition-colors ${
                    filter === t.id
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onAddDebt}
              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Borç Ekle</span>
            </button>
          </div>
        </div>

        {visibleDebts.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-2.5">
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {filter === 'open'
                ? 'Açık borç kaydı bulunmuyor.'
                : filter === 'closed'
                  ? 'Henüz kapatılmış borç kaydı yok.'
                  : 'Henüz borç kaydı eklenmemiş.'}
            </p>
            <button
              type="button"
              onClick={onAddDebt}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yeni Borç Ekle</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleDebts.map((debt) => {
              const m = computeDebtMetrics(debt);
              const unit = DEBT_ASSET_UNITS[debt.assetType];
              const isPaying = payingId === debt.id;

              return (
                <div
                  key={debt.id}
                  className={`p-3 sm:px-4 space-y-2 transition-colors ${
                    m.isClosed
                      ? 'bg-slate-50/60 dark:bg-slate-950/40'
                      : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                          {debt.lenderName}
                        </span>
                        {debt.purpose && (
                          <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            {debt.purpose}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                            m.isClosed
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {m.isClosed ? 'Kapatıldı' : 'Açık Borç'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {DEBT_ASSET_LABELS[debt.assetType]}
                        </span>
                        {' · '}
                        Alınan: <strong className="font-mono">{formatAssetQuantity(m.quantity, debt.assetType)}</strong>
                        {debt.assetType !== 'TRY' && (
                          <>
                            {' · '}Kur:{' '}
                            <span className="font-mono">
                              {formatCurrency(m.conversionRate, currency, masked)}
                            </span>
                          </>
                        )}
                        {' · '}Bozdurma:{' '}
                        <strong className="font-mono text-slate-800 dark:text-slate-200">
                          {formatCurrency(m.convertedTryTotal, currency, masked)}
                        </strong>
                      </p>

                      {debt.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {debt.date} · {debt.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {m.isClosed ? 'Kapanış' : 'Kalan Borç'}
                        </p>
                        <p
                          className={`text-sm font-extrabold font-mono tabular-nums ${
                            m.isClosed
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {m.isClosed
                            ? '0 ' + unit
                            : formatAssetQuantity(m.remainingQuantity, debt.assetType)}
                        </p>
                        {!m.isClosed && (
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            ≈ {formatCurrency(m.remainingTryTotal, currency, masked)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {!m.isClosed ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPayingId(isPaying ? null : debt.id);
                                setPayAmountInput('');
                              }}
                              className="min-h-[32px] px-2 py-1 rounded-lg border border-sky-200 dark:border-slate-700 bg-sky-50/70 dark:bg-slate-800 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 whitespace-nowrap"
                            >
                              Ödeme Gir
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCloseDebt(debt)}
                              aria-label={`${debt.lenderName} borcunu kapat`}
                              className="min-h-[32px] px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Kapat</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReopenDebt(debt)}
                            aria-label={`${debt.lenderName} borcunu yeniden aç`}
                            className="min-h-[32px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Yeniden Aç</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onEditDebt(debt)}
                          aria-label={`${debt.lenderName} borcunu düzenle`}
                          className="min-h-[32px] min-w-[32px] rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-center"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDebt(debt.id)}
                          aria-label={`${debt.lenderName} borcunu sil`}
                          className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* İlerleme Çubuğu */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          m.isClosed ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${m.progressPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      Ödenen: {formatAssetQuantity(m.paidQuantity, debt.assetType)} (%{m.progressPct.toFixed(0)})
                    </span>
                  </div>

                  {/* Hızlı Kısmi Ödeme Satırı */}
                  {isPaying && !m.isClosed && (
                    <div className="pt-1 flex items-center gap-2 flex-wrap">
                      <label htmlFor={`pay-${debt.id}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Ödenen Miktar ({unit}):
                      </label>
                      <input
                        id={`pay-${debt.id}`}
                        type="number"
                        step="any"
                        min="0.0001"
                        max={m.remainingQuantity}
                        value={payAmountInput}
                        onChange={(e) => setPayAmountInput(e.target.value)}
                        placeholder={`Maks: ${m.remainingQuantity}`}
                        className="w-28 min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-sky-300 dark:border-sky-700 text-xs font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => handlePartialPay(debt)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                      >
                        Ödemeyi İşle
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayingId(null)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600"
                      >
                        İptal
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
