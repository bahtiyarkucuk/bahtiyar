import { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, { icon: string; text: string }> = {
  sm: { icon: 'w-8 h-8', text: 'text-base' },
  md: { icon: 'w-9 h-9', text: 'text-xl' },
  lg: { icon: 'w-14 h-14', text: 'text-2xl' },
};

export function BrandLogo({ size = 'md', showText = true, subtitle }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `nakitizi-bg-${uid}`;
  const trailId = `nakitizi-trail-${uid}`;
  const classes = SIZE_CLASSES[size];

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${classes.icon} shrink-0 drop-shadow-xs`}
      >
        <defs>
          <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E1B4B" />
            <stop offset="52%" stopColor="#0F4C5C" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <linearGradient id={trailId} x1="12" y1="48" x2="52" y2="16" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#6EE7B7" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgId})`} />
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="15"
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="1.5"
        />
        <path
          d="M12 46C18.5 46 21.5 39.5 27.5 39.5C32.5 39.5 34.5 43.5 39 41.5C44.5 39 48.5 25.5 52 17"
          stroke={`url(#${trailId})`}
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="52" cy="17" r="3.4" fill="#A7F3D0" />
        <path
          d="M25.5 16V43.5C25.5 45.2 26.8 46.5 28.5 46.5C34.8 46.5 39.2 42.4 40.5 36.2"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19 26.5L35 21.5M19 33L35 28"
          stroke="#FFFFFF"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      </svg>

      {showText && (
        <div className="min-w-0 leading-tight">
          <span
            className={`${classes.text} font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap`}
          >
            Nakit<span className="text-emerald-600 dark:text-emerald-400">İzi</span>
          </span>
          {subtitle && (
            <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
