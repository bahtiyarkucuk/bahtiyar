import { useEffect, useState } from 'react';
import { Calculator, Percent, Plus, Sparkles } from 'lucide-react';
import type { CurrencyCode } from '../types/finance';
import { computeInterestProjection, formatCurrency } from '../utils/finance';

interface SavingsInterestCalculatorProps {
  savingsBalance: number;
  defaultRate?: number;
  currency: CurrencyCode;
  masked: boolean;
  onApplyInterest?: (netAmount: number, days: number, annualRate: number) => Promise<void> | void;
}

const DAY_PRESETS = [1, 7, 30, 90, 365] as const;

export function SavingsInterestCalculator({
  savingsBalance,
  defaultRate = 31,
  currency,
  masked,
  onApplyInterest,
}: SavingsInterestCalculatorProps) {
  const [principalInput, setPrincipalInput] = useState<string>(
    savingsBalance > 0 ? String(savingsBalance) : '30000',
  );
  const [rateInput, setRateInput] = useState<string>(String(defaultRate || 31));
  const [daysInput, setDaysInput] = useState<string>('1');
  const [withholdingRate, setWithholdingRate] = useState<number>(0);
  const [applying, setApplying] = useState(false);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  useEffect(() => {
    setRateInput(String(defaultRate ?? 31));
  }, [defaultRate]);

  const parsedPrincipal = Number(principalInput.replace(',', '.')) || 0;
  const parsedRate = Number(rateInput.replace(',', '.')) || 0;
  const parsedDays = Math.max(1, Math.min(3650, Math.round(Number(daysInput) || 1)));

  const projection = computeInterestProjection({
    principal: parsedPrincipal,
    annualRate: parsedRate,
    days: parsedDays,
    withholdingRate,
  });

  const handleUseCurrentBalance = () => {
    setPrincipalInput(String(Math.max(0, savingsBalance)));
    setAppliedMsg(null);
  };

  const handleAddInterestToAccount = async () => {
    if (!onApplyInterest || projection.periodNet <= 0) return;
    setApplying(true);
    setAppliedMsg(null);
    try {
      await onApplyInterest(projection.periodNet, projection.days, projection.annualRate);
      setAppliedMsg(
        `${projection.days} günlük ${formatCurrency(projection.periodNet, currency, false)} faiz getirisi birikim hesabına eklendi.`,
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <section
      aria-label="Günlük Birikim Faiz Hesaplayıcı"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
    >
      <div className="px-3.5 py-2.5 bg-teal-50/45 dark:bg-slate-900/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Calculator className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Günlük Birikim Faiz Hesaplama (%{projection.annualRate})
            </h3>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Günlük Getiri = Anapara × (%{projection.annualRate} / 365)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentBalance}
          className="min-h-[32px] px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-teal-200 dark:border-slate-700 text-[11px] sm:text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-50 transition-colors whitespace-nowrap"
        >
          Mevcut Bakiyeyi Kullan ({formatCurrency(savingsBalance, currency, masked)})
        </button>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label
              htmlFor="calc-principal"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              Anapara Tutarı
            </label>
            <input
              id="calc-principal"
              type="number"
              min="0"
              step="100"
              value={principalInput}
              onChange={(e) => {
                setPrincipalInput(e.target.value);
                setAppliedMsg(null);
              }}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label
              htmlFor="calc-rate"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              Yıllık Faiz Oranı (%)
            </label>
            <div className="relative">
              <input
                id="calc-rate"
                type="number"
                min="0"
                max="200"
                step="0.5"
                value={rateInput}
                onChange={(e) => {
                  setRateInput(e.target.value);
                  setAppliedMsg(null);
                }}
                className="w-full min-h-[38px] pl-3 pr-9 py-1.5 rounded-xl bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <Percent className="w-4 h-4 text-teal-600 dark:text-teal-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div>
            <label
              htmlFor="calc-stopaj"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              Stopaj Kesintisi
            </label>
            <select
              id="calc-stopaj"
              value={withholdingRate}
              onChange={(e) => setWithholdingRate(Number(e.target.value))}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value={0}>%0 (Brüt Hesap)</option>
              <option value={10}>%10 Stopajlı Net</option>
              <option value={15}>%15 Stopajlı Net</option>
            </select>
          </div>
        </div>

        {/* Gün Seçimi */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Vade (Gün):</span>
          {DAY_PRESETS.map((preset) => {
            const active = projection.days === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setDaysInput(String(preset))}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  active
                    ? 'bg-teal-600 border-teal-600 text-white'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-teal-50'
                }`}
              >
                {preset === 1 ? '1 Gün' : preset === 365 ? '1 Yıl (365)' : `${preset} Gün`}
              </button>
            );
          })}
          <input
            type="number"
            min="1"
            max="3650"
            aria-label="Özel gün sayısı"
            value={daysInput}
            onChange={(e) => setDaysInput(e.target.value)}
            className="w-18 min-h-[32px] px-2 py-1 rounded-lg bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Sonuç Kartları */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="px-2.5 py-2 rounded-xl bg-emerald-50/45 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60">
            <p className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
              Günlük Net Kazanç
            </p>
            <p className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              +{formatCurrency(projection.dailyNet, currency, masked)}
            </p>
          </div>

          <div className="px-2.5 py-2 rounded-xl bg-teal-50/45 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-900/60">
            <p className="text-[10px] font-bold text-teal-800 dark:text-teal-300">
              {projection.days} Günlük Getiri
            </p>
            <p className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
              +{formatCurrency(projection.periodNet, currency, masked)}
            </p>
          </div>

          <div className="px-2.5 py-2 rounded-xl bg-sky-50/45 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/60">
            <p className="text-[10px] font-bold text-sky-800 dark:text-sky-300">
              30 Günlük Tahmin
            </p>
            <p className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
              +{formatCurrency(projection.monthlyNet, currency, masked)}
            </p>
          </div>

          <div className="px-2.5 py-2 rounded-xl bg-indigo-50/45 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60">
            <p className="text-[10px] font-bold text-indigo-800 dark:text-indigo-300">
              {projection.days} Gün Sonu Bakiye
            </p>
            <p className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-indigo-700 dark:text-indigo-400 mt-0.5">
              {formatCurrency(projection.finalBalanceNet, currency, masked)}
            </p>
          </div>
        </div>

        {onApplyInterest && projection.periodNet > 0 && (
          <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>Yıllık toplam getiri tahmini: {formatCurrency(projection.yearlyNet, currency, masked)}</span>
            </p>
            <button
              type="button"
              disabled={applying}
              onClick={handleAddInterestToAccount}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {applying
                  ? 'Ekleniyor...'
                  : `${projection.days} Günlük Faizi Birikime Ekle`}
              </span>
            </button>
          </div>
        )}

        {appliedMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {appliedMsg}
          </div>
        )}
      </div>
    </section>
  );
}
