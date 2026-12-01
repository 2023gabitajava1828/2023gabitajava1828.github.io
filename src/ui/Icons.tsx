import type { CSSProperties, ReactNode } from 'react';
export type IconName =
  | 'mask'
  | 'menu'
  | 'home'
  | 'plus'
  | 'cards'
  | 'book'
  | 'users'
  | 'settings'
  | 'chart'
  | 'shield'
  | 'moon'
  | 'sun'
  | 'download'
  | 'upload'
  | 'play'
  | 'pause'
  | 'check'
  | 'close'
  | 'lock'
  | 'unlock'
  | 'eye'
  | 'clock'
  | 'edit'
  | 'archive'
  | 'trash'
  | 'search'
  | 'back'
  | 'undo'
  | 'redo'
  | 'volume'
  | 'spark'
  | 'vote'
  | 'display'
  | 'file'
  | 'doctor'
  | 'detective'
  | 'target'
  | 'star'
  | 'help';
export function TeamSymbol({ symbol, size = 16 }: { symbol: string; size?: number }) {
  return Object.hasOwn(paths, symbol) ? (
    <Icon name={symbol as IconName} size={size} />
  ) : (
    <span aria-hidden="true">{symbol.slice(0, 12)}</span>
  );
}
const paths: Record<IconName, ReactNode> = {
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  mask: (
    <>
      <path d="m6 8 2-5 4 1.5L16 3l2 5M3 9h18" />
      <path d="m3 12 4-1 5 2 5-2 4 1-2 6-5 3-2-3-2 3-5-3Z" />
      <path d="m6 14 3 1-1 2-2-1m12-2-3 1 1 2 2-1" />
    </>
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v10H3Z" />
      <path d="M9 20v-7h6v7" />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  cards: (
    <>
      <rect x="7" y="3" width="14" height="18" rx="3" />
      <path d="m7 6-4 1v13l4 1m7-13 3 4-3 4-3-4Z" />
    </>
  ),
  book: (
    <>
      <path d="M12 6c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v15" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" />
    </>
  ),
  settings: (
    <>
      <path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18M7 16V9m5 7V5m5 11v-4" />
    </>
  ),
  shield: (
    <>
      <path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  moon: <path d="M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5" />
    </>
  ),
  play: <path d="m7 3 14 9-14 9Z" />,
  pause: (
    <>
      <path d="M7 4v16M17 4v16" />
    </>
  ),
  check: <path d="m4 12 5 5L20 6" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="3" />
      <path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2" />
    </>
  ),
  unlock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="3" />
      <path d="M8 10V6a4 4 0 0 1 8 0m-4 9v2" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  edit: (
    <>
      <path d="m4 16 12-12 4 4L8 20H4Zm9-9 4 4" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="3" width="18" height="5" rx="1" />
      <path d="M5 8v13h14V8m-10 5h6" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6" />
    </>
  ),
  back: <path d="m14 4-8 8 8 8" />,
  undo: (
    <>
      <path d="m7 3-5 5 5 5M2 8h12a7 7 0 0 1 0 14" />
    </>
  ),
  redo: (
    <>
      <path d="m17 3 5 5-5 5m5-5H10a7 7 0 0 0 0 14" />
    </>
  ),
  volume: (
    <>
      <path d="m3 9 4 0 6-5v16l-6-5H3Zm14-2a8 8 0 0 1 0 10m3-13a12 12 0 0 1 0 16" />
    </>
  ),
  spark: (
    <>
      <path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
    </>
  ),
  vote: (
    <>
      <path d="m6 12-3 5v4h18v-4l-3-5M7 17h10" />
      <rect x="8" y="2" width="8" height="11" rx="1" />
      <path d="m10 7 2 2 2-3" />
    </>
  ),
  display: (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M12 17v4m-5 0h10" />
    </>
  ),
  file: (
    <>
      <path d="M5 2h9l5 5v15H5Zm9 0v6h5M8 12h8m-8 4h8" />
    </>
  ),
  doctor: (
    <>
      <path d="M7 3v6a5 5 0 0 0 10 0V3M5 3h4m6 0h4m-7 11v3a4 4 0 0 0 8 0v-2" />
      <circle cx="20" cy="13" r="2" />
    </>
  ),
  detective: (
    <>
      <path d="M3 11h18M6 11l2-7 4 2 4-2 2 7M5 16h5m4 0h5m-9 0h4" />
      <circle cx="7" cy="17" r="3" />
      <circle cx="17" cy="17" r="3" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v5m0 12v5M1 12h5m12 0h5" />
    </>
  ),
  star: <path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1Z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 3v.1" />
    </>
  ),
};
export function Icon({
  name = 'mask',
  size = 22,
  className = '',
  style,
}: {
  name?: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      {paths[name] || paths.mask}
    </svg>
  );
}
