import React from 'react';

// Duboard category icons. Duotone: outline + soft fill follow currentColor, highlight is amber.
// Drawn on a 32x32 grid, 1.8 stroke, round joins.
const HI = '#f59e0b';
const SOFT = { fill: 'currentColor', fillOpacity: 0.1 };
const HIGH = { fill: HI, stroke: 'none' };

const ICONS = {
  all: (
    <>
      <rect x="5" y="5" width="9.5" height="9.5" rx="3" {...SOFT} />
      <rect x="17.5" y="5" width="9.5" height="9.5" rx="3" {...HIGH} />
      <rect x="5" y="17.5" width="9.5" height="9.5" rx="3" {...SOFT} />
      <rect x="17.5" y="17.5" width="9.5" height="9.5" rx="3" {...SOFT} />
    </>
  ),
  electronics: (
    <>
      <rect x="9" y="3.5" width="14" height="25" rx="4" {...SOFT} />
      <path d="M14 7h4" />
      <rect x="12" y="10.5" width="8" height="10" rx="2" {...HIGH} />
      <circle cx="16" cy="25" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  cars: (
    <>
      <path d="M3.5 20v-3.2c0-1 .6-1.8 1.6-2.1L9 13.6l2.5-4.1c.4-.6 1-1 1.8-1h6.2c.8 0 1.4.4 1.8 1l2.6 4.1 3.2.9c1 .3 1.6 1.1 1.6 2.1V20c0 .8-.7 1.5-1.5 1.5h-21C4.2 21.5 3.5 20.8 3.5 20z" {...SOFT} />
      <path d="M12.2 10.4 10.4 13.6H16v-3.2zM17.8 10.4v3.2h5.5l-2-3.2z" {...HIGH} />
      <circle cx="10" cy="22" r="3" fill="var(--surface, #fff)" />
      <circle cx="22.5" cy="22" r="3" fill="var(--surface, #fff)" />
      <circle cx="10" cy="22" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="22.5" cy="22" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  car_rental: (
    <>
      <path d="M3.5 22v-2.8c0-1 .6-1.7 1.5-2l3.4-1 2.2-3.6c.4-.6 1-1 1.7-1h5.4c.7 0 1.3.4 1.7 1l2.3 3.6 2.8.9c.9.3 1.5 1 1.5 2V22c0 .8-.7 1.5-1.5 1.5H5c-.8 0-1.5-.7-1.5-1.5z" {...SOFT} />
      <circle cx="9" cy="24" r="2.7" fill="var(--surface, #fff)" />
      <circle cx="20.5" cy="24" r="2.7" fill="var(--surface, #fff)" />
      <circle cx="24" cy="7.5" r="3.6" fill={HI} stroke="none" />
      <path d="m21.4 10-4.6 4.4M18.6 12.6l1.5 1.5" stroke={HI} strokeWidth="1.9" />
      <circle cx="24.6" cy="6.9" r="1.1" fill="var(--surface, #fff)" stroke="none" />
    </>
  ),
  sport: (
    <>
      <circle cx="8.5" cy="21" r="5" {...SOFT} />
      <circle cx="23.5" cy="21" r="5" {...SOFT} />
      <path d="M8.5 21 13 11.5h7l3.5 9.5M13 11.5l3.2 9.5H8.5M16.2 21l4.6-7" />
      <path d="M11 9h4M20 11.5l-.8-3.5h3" stroke={HI} strokeWidth="1.9" />
      <circle cx="16.2" cy="21" r="1.4" {...HIGH} />
    </>
  ),
  furniture: (
    <>
      <rect x="7" y="7" width="18" height="10" rx="3.5" {...SOFT} />
      <rect x="3.5" y="13.5" width="25" height="9" rx="3.5" {...SOFT} />
      <rect x="9" y="16" width="14" height="3.4" rx="1.7" {...HIGH} />
      <path d="M8 22.5v3M24 22.5v3" />
    </>
  ),
  home: (
    <>
      <path d="M4.5 15 16 5.5 27.5 15" />
      <path d="M7.5 13v11a2.5 2.5 0 0 0 2.5 2.5h12a2.5 2.5 0 0 0 2.5-2.5V13L16 6.2z" {...SOFT} />
      <rect x="13.5" y="18.5" width="5" height="8" rx="1.6" {...HIGH} />
    </>
  ),
  clothes: (
    <>
      <path d="M11.5 4.5 3.5 8.8l3 5.4 3-1.6V26.5h13V12.6l3 1.6 3-5.4-8-4.3c-.5 2.2-2.3 3.4-4.5 3.4s-4-1.2-4.5-3.4z" {...SOFT} />
      <path d="M12.5 4.8c.6 2 2.2 3 3.5 3s2.9-1 3.5-3" />
      <rect x="12.5" y="17" width="7" height="3" rx="1.5" {...HIGH} />
    </>
  ),
  kids: (
    <>
      <circle cx="8.5" cy="9.5" r="3.4" {...SOFT} />
      <circle cx="23.5" cy="9.5" r="3.4" {...SOFT} />
      <circle cx="16" cy="17.5" r="9" {...SOFT} />
      <ellipse cx="16" cy="20.5" rx="3.6" ry="3" {...HIGH} />
      <circle cx="12.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="19.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="16" cy="19.6" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  services: (
    <>
      <path d="M20.5 4.5a6.6 6.6 0 0 0-6.2 8.8L5.4 22.2a2.7 2.7 0 0 0 3.8 3.8l8.9-8.9a6.6 6.6 0 0 0 8.8-6.2c0-.5-.1-1-.2-1.4l-4 4-3.4-.8-.8-3.4 4-4a6.8 6.8 0 0 0-2-.8z" {...SOFT} />
      <circle cx="7.6" cy="24.2" r="1.3" {...HIGH} />
    </>
  ),
  jobs: (
    <>
      <path d="M12 9.5V8a2.5 2.5 0 0 1 2.5-2.5h3A2.5 2.5 0 0 1 20 8v1.5" />
      <rect x="3.5" y="9.5" width="25" height="17" rx="4" {...SOFT} />
      <path d="M3.5 17.5h25" />
      <rect x="13.5" y="15" width="5" height="5" rx="1.6" fill={HI} stroke="none" />
    </>
  ),
  free: (
    <>
      <rect x="5" y="14" width="22" height="13" rx="3" {...SOFT} />
      <rect x="3.5" y="9.5" width="25" height="5.5" rx="2.4" {...SOFT} />
      <rect x="14.4" y="9.5" width="3.2" height="17.5" rx="1" {...HIGH} />
      <path d="M16 9.5c-2.8-.4-5.8-2-5-4.2.8-1.9 4.2-1 5 4.2zM16 9.5c2.8-.4 5.8-2 5-4.2-.8-1.9-4.2-1-5 4.2z" />
    </>
  ),
  other: (
    <>
      <path d="M4.5 10.5 16 4.5l11.5 6v11L16 27.5l-11.5-6z" {...SOFT} />
      <path d="M4.5 10.5 16 16.5l11.5-6M16 16.5v11" />
      <path d="M10.2 7.6l11.4 6" stroke={HI} strokeWidth="1.5" />
    </>
  ),
};

export function CatIcon({ k, size = 30, fallback = null, className = '' }) {
  const g = ICONS[k];
  if (!g) return fallback;
  return (
    <svg className={`ci ${className}`} viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{g}</svg>
  );
}

// Bottom tab icons (inherit currentColor; the "add" one is drawn white inside its gradient block).
const TABS = {
  feed: (
    <>
      <rect x="4.5" y="5" width="23" height="10" rx="3.2" {...SOFT} />
      <rect x="4.5" y="18" width="10.5" height="9" rx="3" {...SOFT} />
      <rect x="17.5" y="18" width="10" height="9" rx="3" {...HIGH} />
    </>
  ),
  add: <path d="M16 7.5v17M7.5 16h17" strokeWidth="2.2" />,
  my: (
    <>
      <circle cx="16" cy="11.5" r="5.2" {...SOFT} />
      <path d="M5.5 27c1-5.2 5-8.3 10.5-8.3S25.5 21.8 26.5 27" />
      <circle cx="22.5" cy="8" r="1.7" {...HIGH} />
    </>
  ),
  admin: (
    <>
      <path d="M16 4 6 8v8.2c0 5.8 4 9.8 10 11.8 6-2 10-6 10-11.8V8z" {...SOFT} />
      <path d="m11.5 16.2 3.3 3.3 6-6.2" stroke={HI} strokeWidth="2" />
    </>
  ),
};

export function TabIcon({ k, size = 24 }) {
  return (
    <svg className="ci" viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{TABS[k]}</svg>
  );
}

// Empty-state illustrations.
const ART = {
  box: ICONS.other,
  search: (
    <>
      <circle cx="14" cy="14" r="8.5" {...SOFT} />
      <path d="m20.5 20.5 7 7" />
      <path d="M10.5 14h7" stroke={HI} strokeWidth="1.8" />
    </>
  ),
  star: <path d="m16 4.5 3.4 7 7.6 1.1-5.5 5.4 1.3 7.6-6.8-3.6-6.8 3.6 1.3-7.6L5 12.6l7.6-1.1z" {...SOFT} />,
  bell: (
    <>
      <path d="M8 22v-7a8 8 0 0 1 16 0v7l2 2.5H6z" {...SOFT} />
      <path d="M13 27.5a3.2 3.2 0 0 0 6 0" />
      <circle cx="23" cy="8" r="2.4" {...HIGH} />
    </>
  ),
  check: (
    <>
      <circle cx="16" cy="16" r="11.5" {...SOFT} />
      <path d="m10.5 16.5 4 4 7.5-8" stroke={HI} strokeWidth="2" />
    </>
  ),
  alert: (
    <>
      <circle cx="16" cy="16" r="11.5" {...SOFT} />
      <path d="M16 9.5v8" stroke={HI} strokeWidth="2" />
      <circle cx="16" cy="22" r="1.2" fill={HI} stroke="none" />
    </>
  ),
  doc: (
    <>
      <rect x="6.5" y="4.5" width="19" height="23" rx="4" {...SOFT} />
      <path d="M16 11v10M11 16h10" stroke={HI} strokeWidth="2" />
    </>
  ),
};

export function ArtIcon({ k, size = 56 }) {
  return (
    <svg className="ci" viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ART[k]}</svg>
  );
}

export const PinIcon = ({ size = 12 }) => (
  <svg className="ci inl" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.4" /></svg>
);
export const CamIcon = ({ size = 12 }) => (
  <svg className="ci inl" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.4" /></svg>
);

// Small line icons (24 grid) used inline in text; they follow currentColor.
const line = (body, sw = 1.8) => ({ size = 14, filled = false }) => (
  <svg className="ci inl" viewBox="0 0 24 24" width={size} height={size} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{body}</svg>
);
export const StarIcon = line(<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2l-5.6 3 1.1-6.2L3 9.6l6.2-.9z" />);
export const ShareIcon = line(<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />);
export const FlagIcon = line(<path d="M5 21V4M5 4h11l-2 4 2 4H5" />);
export const ShieldIcon = line(<path d="M12 3 5 6v5.5c0 4.5 3 7.6 7 9.5 4-1.9 7-5 7-9.5V6z" />);
export const ChatIcon = line(<path d="M21 12a8 8 0 0 1-11.7 7L4 20.5l1.6-4.6A8 8 0 1 1 21 12z" />);
export const BellIcon = line(<path d="M6 17v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21a2 2 0 0 0 4 0" />);
export const HelpIcon = line(<><circle cx="12" cy="12" r="9" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 17h.01" /></>);
export const PhoneIcon = line(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />);
export const CopyIcon = line(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></>);
export const GlobeIcon = line(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></>);
export const EyeIcon = line(<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>);
export const RefreshIcon = line(<path d="M20 11a8 8 0 1 0-1.6 5.6M20 4v7h-7" />);
export const MoreIcon = ({ size = 20 }) => (
  <svg className="ci inl" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>
);
export const PencilIcon = line(<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1zM14.5 6.5l3 3" />);

export const BoxIcon = line(<path d="M4 8l8-4 8 4v8.5L12 21l-8-4.500zM4 8l8 4.200L20 8M12 12.200V21" />);
export const ClockIcon = line(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5.200l3.400 2" /></>);
export const LockIcon = line(<><rect x="5" y="11" width="14" height="9.500" rx="2.500" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>);
export const BoltIcon = line(<path d="M13 3 5 13.500h6L10.500 21 19 10.500h-6z" />);
export const CheckIcon = line(<path d="m5 12.500 4.500 4.500L19 7.500" />, 2.2);
