import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface PinLockScreenProps {
  onUnlock: (pin: string) => Promise<boolean>;
}

export function PinLockScreen({ onUnlock }: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onUnlock(pin);
    if (!ok) {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 text-center shadow-sm"
      >
        <div className="flex flex-col items-center gap-2">
          <BrandLogo size="lg" showText={false} />
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Lock className="w-3.5 h-3.5" />
            Güvenlik Kilidi
          </span>
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-bold">Nakitİzi Kilitli</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Finansal verilerinize erişmek için 4 haneli güvenlik PIN kodunuzu girin.
          </p>
        </div>

        <div>
          <label htmlFor="unlock-pin" className="sr-only">
            4 Haneli PIN Kodu
          </label>
          <input
            id="unlock-pin"
            type="password"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            value={pin}
            onChange={(e) => {
              setError(false);
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
            }}
            placeholder="••••"
            autoFocus
            className="w-full min-h-[48px] text-center text-2xl tracking-[0.6em] font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 mt-2 font-medium">
              PIN kodu hatalı. Lütfen tekrar deneyin.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={pin.length !== 4}
          className="w-full min-h-[46px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
        >
          Kilidi Aç
        </button>
      </form>
    </div>
  );
}
