import React from 'react';

// Duboard category icons. Duotone: outline + soft fill follow currentColor, highlight is amber.
// Drawn on a 32x32 grid, 1.8 stroke, round joins.
const HI = '#f59e0b';
const SOFT = { fill: 'currentColor', fillOpacity: 0.16 };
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
      <path d="M10.2 7.6l11.4 6" stroke={HI} strokeWidth="2.4" />
    </>
  ),
};

export function CatIcon({ k, size = 30, fallback = null, className = '' }) {
  const g = ICONS[k];
  if (!g) return fallback;
  return (
    <svg className={`ci ${className}`} viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{g}</svg>
  );
}
