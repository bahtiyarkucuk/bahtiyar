import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, X } from 'lucide-react';
import {
  DEBT_ASSET_LABELS,
  DEBT_ASSET_UNITS,
  DEFAULT_DEBT_RATES,
  type CurrencyCode,
  type DebtAssetType,
  type DebtRecord,
} from '../types/finance';
import { formatCurrency, roundQuantity, validateDebtInput } from '../utils/finance';
import { generateSafeId } from '../utils/security';

interface DebtModalProps {
  isOpen: boolean;
  initialData?: DebtRecord | null;
  ownerId: string;
  profileId: string;
  currency: CurrencyCode;
  defaultRates?: Partial<Record<DebtAssetType, number>>;
  onClose: () => void;
  onSave: (debt: DebtRecord) => Promise<void> | void;
}

const ASSET_OPTIONS: DebtAssetType[] = [
  'XAU_GRAM',
  'XAU_QUARTER',
  'XAU_HALF',
  'XAU_FULL',
  'USD',
  'EUR',
  'TRY',
];

const PURPOSE_PRESETS = ['Ev Alımı', 'Araç', 'Düğün', 'Genel'] as const;

export function DebtModal({
  isOpen,
  initialData,
  ownerId,
  profileId,
  currency,
  defaultRates,
  onClose,
  onSave,
}: DebtModalProps) {
  const mergedRates: Record<DebtAssetType, number> = {
    TRY: 1,
    USD: defaultRates?.USD ?? DEFAULT_DEBT_RATES.USD,
    EUR: defaultRates?.EUR ?? DEFAULT_DEBT_RATES.EUR,
    XAU_GRAM: defaultRates?.XAU_GRAM ?? DEFAULT_DEBT_RATES.XAU_GRAM,
    XAU_QUARTER: defaultRates?.XAU_QUARTER ?? DEFAULT_DEBT_RATES.XAU_QUARTER,
    XAU_HALF: defaultRates?.XAU_HALF ?? DEFAULT_DEBT_RATES.XAU_HALF,
    XAU_FULL: defaultRates?.XAU_FULL ?? DEFAULT_DEBT_RATES.XAU_FULL,
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  const [lenderName, setLenderName] = useState(initialData?.lenderName ?? '');
  const [purpose, setPurpose] = useState(initialData?.purpose ?? 'Ev Alımı');
  const [assetType, setAssetType] = useState<DebtAssetType>(initialData?.assetType ?? 'XAU_GRAM');
  const [quantity, setQuantity] = useState(initialData ? String(initialData.quantity) : '');
  const [conversionRate, setConversionRate] = useState(
    initialData ? String(initialData.conversionRate) : String(mergedRates['XAU_GRAM']),
  );
  const [paidQuantity, setPaidQuantity] = useState(
    initialData ? String(initialData.paidQuantity) : '0',
  );
  const [date, setDate] = useState(initialData?.date ?? todayIso);
  const [dueDate, setDueDate] = useState(initialData?.dueDate ?? '');
  const [isClosed, setIsClosed] = useState(initialData?.status === 'closed');
  const [notes, setNotes] = useState(initialData?.notes ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialData) {
      setLenderName(initialData.lenderName);
      setPurpose(initialData.purpose || 'Ev Alımı');
      setAssetType(initialData.assetType);
      setQuantity(String(initialData.quantity));
      setConversionRate(String(initialData.conversionRate));
      setPaidQuantity(String(initialData.paidQuantity));
      setDate(initialData.date);
      setDueDate(initialData.dueDate || '');
      setIsClosed(initialData.status === 'closed');
      setNotes(initialData.notes || '');
      setErrorMsg(null);
    } else {
      setLenderName('');
      setPurpose('Ev Alımı');
      setAssetType('XAU_GRAM');
      setQuantity('');
      setConversionRate(String(mergedRates['XAU_GRAM']));
      setPaidQuantity('0');
      setDate(todayIso);
      setDueDate('');
      setIsClosed(false);
      setNotes('');
      setErrorMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleAssetChange = (nextAsset: DebtAssetType) => {
    setAssetType(nextAsset);
    if (!initialData || initialData.assetType !== nextAsset) {
      setConversionRate(String(nextAsset === 'TRY' ? 1 : mergedRates[nextAsset] ?? 1));
    }
  };

  const parsedQty = Math.max(0, Number(quantity.replace(',', '.')) || 0);
  const parsedRate = assetType === 'TRY' ? 1 : Math.max(0, Number(conversionRate.replace(',', '.')) || 0);
  const parsedPaid = isClosed
    ? parsedQty
    : Math.max(0, Number(paidQuantity.replace(',', '.')) || 0);
  const convertedTryPreview = Math.round(parsedQty * parsedRate * 100) / 100;
  const remainingQtyPreview = Math.max(0, roundQuantity(parsedQty - parsedPaid));
  const unit = DEBT_ASSET_UNITS[assetType];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQty = roundQuantity(Number(quantity.replace(',', '.')));
    const cleanRate = assetType === 'TRY' ? 1 : Math.round(Number(conversionRate.replace(',', '.')) * 100) / 100;
    const rawPaid = isClosed ? cleanQty : roundQuantity(Number(paidQuantity.replace(',', '.')) || 0);

    const validationError = validateDebtInput({
      lenderName,
      purpose,
      assetType,
      quantity: cleanQty,
      paidQuantity: rawPaid,
      conversionRate: cleanRate,
      date,
      notes,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const markClosed = isClosed || rawPaid >= cleanQty;
    const record: DebtRecord = {
      id: initialData?.id ?? generateSafeId('debt'),
      ownerId,
      profileId,
      lenderName: lenderName.trim().slice(0, 80),
      purpose: purpose.trim().slice(0, 80),
      assetType,
      quantity: cleanQty,
      paidQuantity: markClosed ? cleanQty : rawPaid,
      conversionRate: cleanRate,
      convertedTryTotal: Math.round(cleanQty * cleanRate * 100) / 100,
      date,
      dueDate: dueDate.trim().slice(0, 10),
      status: markClosed ? 'closed' : 'open',
      closedAt: markClosed ? initialData?.closedAt || todayIso : '',
      notes: notes.trim().slice(0, 400),
    };

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(record);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Borç kaydı kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initialData ? 'Borç Kaydını Düzenle' : 'Yeni Borç Kaydı Ekle'}
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-lg max-h-[92vh] flex flex-col">
        <div className="px-4 py-3.5 bg-amber-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-t-2xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                {initialData ? 'Borç Kaydını Düzenle' : 'Yeni Borç Kaydı Ekle'}
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Altın, döviz veya TL borcu ve bozdurma TL tutarını kaydedin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Borç formunu kapat"
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="debt-lender"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Kimden Alındı *
              </label>
              <input
                id="debt-lender"
                type="text"
                required
                maxLength={80}
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                placeholder="Örn. Ahmet Dayı / Kayınpeder"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="debt-purpose"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Kullanım Amacı
              </label>
              <input
                id="debt-purpose"
                type="text"
                maxLength={80}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Örn. Ev Alımı"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <div className="flex items-center gap-1 mt-1 flex-wrap">
                {PURPOSE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPurpose(p)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      purpose === p
                        ? 'bg-amber-500 border-amber-500 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="debt-asset"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Borç Türü (Altın / Döviz)
              </label>
              <select
                id="debt-asset"
                value={assetType}
                onChange={(e) => handleAssetChange(e.target.value as DebtAssetType)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {ASSET_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {DEBT_ASSET_LABELS[opt]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="debt-qty"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Alınan Miktar ({unit}) *
              </label>
              <input
                id="debt-qty"
                type="number"
                step="any"
                min="0.0001"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder={assetType === 'XAU_GRAM' ? '20' : '2000'}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="debt-rate"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Bozdurma Kuru (TL)
              </label>
              <input
                id="debt-rate"
                type="number"
                step="0.01"
                min="0.01"
                disabled={assetType === 'TRY'}
                value={assetType === 'TRY' ? '1' : conversionRate}
                onChange={(e) => setConversionRate(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Canlı TL Karşılığı Kutusu */}
          <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-amber-900 dark:text-amber-300">
                Bozdurulan Toplam TL Karşılığı
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-slate-400">
                Kalan: {remainingQtyPreview} {unit}
              </p>
            </div>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-amber-950 dark:text-amber-200">
              {formatCurrency(convertedTryPreview, currency, false)}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="debt-paid"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Ödenen Miktar ({unit})
              </label>
              <input
                id="debt-paid"
                type="number"
                step="any"
                min="0"
                disabled={isClosed}
                value={isClosed ? quantity : paidQuantity}
                onChange={(e) => setPaidQuantity(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="debt-date"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Alınma Tarihi
              </label>
              <input
                id="debt-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="debt-due"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Hedef Tarih (Ops.)
              </label>
              <input
                id="debt-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsClosed((prev) => !prev)}
            className={`w-full min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
              isClosed
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isClosed
                ? 'Borç Ödendi / Kapatıldı Olarak İşaretli'
                : 'Borcun Tamamını Ödendi Olarak İşaretle ve Kapat'}
            </span>
          </button>

          <div>
            <label
              htmlFor="debt-notes"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              Notlar
            </label>
            <input
              id="debt-notes"
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Örn. Kuyumcuda 3.150 TL'den bozduruldu..."
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs sm:text-sm font-bold"
            >
              {saving ? 'Kaydediliyor...' : initialData ? 'Güncelle' : 'Borcu Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
