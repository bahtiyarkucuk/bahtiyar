import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { CategoryBreakdownItem, CurrencyCode, YearlyMonthSummary } from '../types/finance';
import { formatCompactCurrency, formatCurrency } from '../utils/finance';

interface CategoryDonutChartProps {
  items: CategoryBreakdownItem[];
  currency: CurrencyCode;
  masked: boolean;
  selectedCategory: string | null;
  onSelectCategory?: (category: string | null) => void;
}

export function CategoryDonutChart({
  items,
  currency,
  masked,
  selectedCategory,
  onSelectCategory,
}: CategoryDonutChartProps) {
  const [expanded, setExpanded] = useState(false);
  const [scrollState, setScrollState] = useState({
    canScroll: false,
    progress: 0,
    thumbRatio: 0.45,
    atBottom: true,
  });
  const listRef = useRef<HTMLDivElement | null>(null);

  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const needsCompactScroll = items.length > 5;

  const updateScrollMetrics = () => {
    const el = listRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const maxScroll = Math.max(0, scrollHeight - clientHeight);
    const canScroll = maxScroll > 6;
    const progress = canScroll ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    const thumbRatio = scrollHeight > 0 ? Math.min(1, Math.max(0.24, clientHeight / scrollHeight)) : 1;
    const atBottom = !canScroll || scrollTop >= maxScroll - 6;
    setScrollState({ canScroll, progress, thumbRatio, atBottom });
  };

  useEffect(() => {
    updateScrollMetrics();
  }, [items, expanded]);

  if (items.length === 0 || total <= 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center">
        <div className="w-28 h-28 rounded-full border-8 border-slate-100 dark:border-slate-800 flex items-center justify-center mb-3">
          <span className="text-xs font-medium text-slate-400">Veri Yok</span>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Bu dönem için henüz gider kaydı bulunmuyor.
        </p>
      </div>
    );
  }

  const size = 180;
  const strokeWidth = 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const activeItem = selectedCategory ? items.find((i) => i.category === selectedCategory) : null;

  return (
    <div className="@container w-full">
      <div className="flex flex-col @[520px]:flex-row items-center @[520px]:items-start gap-4 @[520px]:gap-5">
        <div className="relative shrink-0 @[520px]:mt-1" style={{ width: size, height: size }}>
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90" role="img" aria-label="Kategori gider dağılım grafiği">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              className="stroke-slate-100 dark:stroke-slate-800"
              strokeWidth={strokeWidth}
            />
            {items.map((item) => {
              const fraction = item.amount / total;
              const dashLength = Math.max(2, fraction * circumference - 2);
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += fraction * circumference;
              const isSelected = selectedCategory === item.category;
              const isDimmed = selectedCategory !== null && !isSelected;

              return (
                <circle
                  key={item.category}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={isSelected ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  opacity={isDimmed ? 0.3 : 1}
                  className="cursor-pointer transition-opacity duration-150"
                  onClick={() => onSelectCategory?.(isSelected ? null : item.category)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
              {activeItem ? activeItem.category : 'Toplam Gider'}
            </span>
            <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCompactCurrency(activeItem ? activeItem.amount : total, currency, masked)}
            </span>
            {activeItem && (
              <span className="text-[11px] font-mono tabular-nums text-teal-600 dark:text-teal-400">
                %{activeItem.percentage.toFixed(1)}
              </span>
            )}
          </div>
        </div>

        {/* Belirgin Çerçeveli & Kaydırılabilir Kategori Listesi Alanı */}
        <div className="w-full min-w-0 flex-1 rounded-xl border border-violet-200/90 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/60 overflow-hidden shadow-2xs">
          <div className="px-3 py-2 bg-violet-50/80 dark:bg-slate-900/90 border-b border-violet-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold text-violet-950 dark:text-slate-200 whitespace-nowrap">
                Kategoriler ({items.length})
              </span>
              {needsCompactScroll && !expanded && (
                <span className="px-1.5 py-0.5 rounded-md bg-violet-100 dark:bg-violet-900/50 text-[10px] font-bold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                  Kaydırılabilir alan
                </span>
              )}
            </div>

            {needsCompactScroll && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                className="min-h-[26px] px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-violet-200 dark:border-slate-700 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-100/60 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{expanded ? 'Daralt' : 'Tümünü Gör'}</span>
                {expanded ? (
                  <ChevronUp className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                )}
              </button>
            )}
          </div>

          <div className="relative">
            <div
              ref={listRef}
              onScroll={updateScrollMetrics}
              data-testid="category-scroll-box"
              className={`p-1.5 space-y-1 ${
                !expanded && needsCompactScroll
                  ? 'max-h-[212px] overflow-y-auto overscroll-contain pr-3.5'
                  : ''
              }`}
            >
            {items.map((item) => {
              const isSelected = selectedCategory === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => onSelectCategory?.(isSelected ? null : item.category)}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-violet-100/90 dark:bg-slate-800 ring-1 ring-violet-300 dark:ring-violet-700'
                      : 'bg-white/80 dark:bg-slate-900/70 hover:bg-violet-50/70 dark:hover:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {item.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      %{item.percentage.toFixed(0)}
                    </span>
                    <span className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(item.amount, currency, masked)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Kart içi kaydırma konumu göstergesi (tarayıcı scrollbar'ından bağımsız görsel iz) */}
          {!expanded && scrollState.canScroll && (
            <div
              aria-hidden="true"
              className="absolute right-1 top-2 bottom-2 w-1.5 rounded-full bg-violet-200/70 dark:bg-slate-800 pointer-events-none overflow-hidden"
            >
              <div
                className="w-full rounded-full bg-violet-500/85 dark:bg-violet-400/80 transition-transform duration-75"
                style={{
                  height: `${Math.round(scrollState.thumbRatio * 100)}%`,
                  transform: `translateY(${Math.round(
                    scrollState.progress * ((1 / scrollState.thumbRatio - 1) * 100),
                  )}%)`,
                }}
              />
            </div>
          )}

          {/* Alt kaydırma ipucu gölgesi */}
          {!expanded && scrollState.canScroll && !scrollState.atBottom && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-slate-100/95 via-slate-50/75 to-transparent dark:from-slate-950/95 dark:via-slate-950/75 flex items-end justify-center pb-1"
            >
              <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300 inline-flex items-center gap-0.5">
                <ChevronDown className="w-3 h-3" />
                <span>Devamı için liste içinde kaydırın</span>
              </span>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

interface CashflowBarChartProps {
  months: YearlyMonthSummary[];
  currency: CurrencyCode;
  masked: boolean;
}

export function CashflowBarChart({ months, currency, masked }: CashflowBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = Math.max(
    1,
    ...months.map((m) => Math.max(m.income, m.expense)),
  );

  const activeMonth = hoveredIdx !== null ? months[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
            <span>Gelir</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
            <span>Gider</span>
          </span>
        </div>
        {activeMonth && (
          <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span>{activeMonth.monthLabel}: </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              +{formatCompactCurrency(activeMonth.income, currency, masked)}
            </span>
            <span className="mx-1.5 text-slate-400">/</span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              -{formatCompactCurrency(activeMonth.expense, currency, masked)}
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto pb-1">
        <div className="min-w-[360px] h-44 flex items-end gap-1.5 sm:gap-2.5 pt-4 border-b border-slate-200 dark:border-slate-800">
          {months.map((m, idx) => {
            const incH = Math.max(m.income > 0 ? 6 : 2, Math.round((m.income / maxVal) * 136));
            const expH = Math.max(m.expense > 0 ? 6 : 2, Math.round((m.expense / maxVal) * 136));
            const isHovered = hoveredIdx === idx;

            return (
              <button
                key={m.monthKey}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
                aria-label={`${m.monthLabel} gelir ${formatCurrency(m.income, currency, masked)}, gider ${formatCurrency(m.expense, currency, masked)}`}
                className={`flex-1 flex flex-col items-center justify-end gap-1.5 py-1 rounded-t-lg transition-colors ${
                  isHovered ? 'bg-slate-100/80 dark:bg-slate-800/50' : ''
                }`}
              >
                <div className="w-full flex items-end justify-center gap-1 h-[140px]">
                  <div
                    className="w-2.5 sm:w-3.5 rounded-t bg-emerald-500/90 dark:bg-emerald-400/90 transition-all duration-200"
                    style={{ height: `${incH}px` }}
                  />
                  <div
                    className="w-2.5 sm:w-3.5 rounded-t bg-rose-500/90 dark:bg-rose-400/90 transition-all duration-200"
                    style={{ height: `${expH}px` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
        <div className="min-w-[360px] flex items-center gap-1.5 sm:gap-2.5 pt-2">
          {months.map((m) => (
            <div
              key={m.monthKey}
              className="flex-1 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              {m.monthLabel}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
