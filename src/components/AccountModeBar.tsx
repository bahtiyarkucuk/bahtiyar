import { Coins, CreditCard, Landmark, PiggyBank, Wallet } from 'lucide-react';
import type { AccountTrackingMode } from '../types/finance';

interface AccountModeBarProps {
  trackingMode: AccountTrackingMode;
  onChangeTrackingMode: (mode: AccountTrackingMode) => void;
  savingsRate?: number;
}

const MODE_ITEMS: {
  id: AccountTrackingMode;
  shortLabel: string;
  fullLabel: string;
  icon: typeof Landmark;
  activeClass: string;
}[] = [
  {
    id: 'all',
    shortLabel: 'Genel',
    fullLabel: 'Genel Özet',
    icon: Landmark,
    activeClass: 'bg-indigo-600 text-white shadow-xs',
  },
  {
    id: 'checking',
    shortLabel: 'Vadesiz',
    fullLabel: 'Vadesiz Hesap',
    icon: Wallet,
    activeClass: 'bg-sky-600 text-white shadow-xs',
  },
  {
    id: 'card',
    shortLabel: 'Kart',
    fullLabel: 'Kredi Kartı',
    icon: CreditCard,
    activeClass: 'bg-rose-600 text-white shadow-xs',
  },
  {
    id: 'savings',
    shortLabel: 'Birikim',
    fullLabel: 'Birikim (%31)',
    icon: PiggyBank,
    activeClass: 'bg-teal-600 text-white shadow-xs',
  },
  {
    id: 'debts',
    shortLabel: 'Borçlar',
    fullLabel: 'Borç Takip',
    icon: Coins,
    activeClass: 'bg-amber-500 text-white shadow-xs',
  },
];

export function AccountModeBar({
  trackingMode,
  onChangeTrackingMode,
  savingsRate = 31,
}: AccountModeBarProps) {
  return (
    <section
      aria-label="Hesap Takip Modu"
      className="grid grid-cols-5 gap-0.5 sm:gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs"
    >
      {MODE_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = trackingMode === item.id;
        const label = item.id === 'savings' ? `Birikim (%${savingsRate})` : item.fullLabel;
        return (
          <button
            key={item.id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={() => onChangeTrackingMode(item.id)}
            className={`min-h-[32px] px-1 sm:px-2 py-1 rounded-lg text-[10px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1.5 transition-all whitespace-nowrap ${
              active
                ? item.activeClass
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>{item.shortLabel}</span>
          </button>
        );
      })}
    </section>
  );
}
