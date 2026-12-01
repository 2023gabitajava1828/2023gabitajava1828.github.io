import { accent, ink, paper, surface, brass } from './role-art-palette';

export const baseArtwork = {
  citizen: (
    <>
      <path d="M14 29 32 14l18 15v22H14Z" fill={paper} />
      <path d="M11 31 32 13l21 18" stroke={accent} strokeWidth="3.5" />
      <circle cx="32" cy="29" r="6" fill={accent} stroke={accent} />
      <path d="M22 50v-6a10 10 0 0 1 20 0v6Z" fill={accent} />
      <path d="m27 39 5 6 5-6M11 51h42" />
    </>
  ),
  mafia: (
    <>
      <path d="m12 25 10-6 10 4 10-4 10 6-4 16-10 6-6-6-6 6-10-6Z" fill={accent} />
      <path d="m17 29 11 2-4 7-7-3Zm30 0-11 2 4 7 7-3Z" fill={paper} stroke={paper} />
      <path d="m32 26-2 9h4m-4 9h4" stroke={paper} />
      <path d="m13 23-3-7m41 7 3-7" />
    </>
  ),
  boss: (
    <>
      <path d="m17 26 6-14h18l6 14Z" fill={accent} />
      <path d="M21 22h22" stroke={brass} strokeWidth="3" />
      <path d="M10 28q22-6 44 0-9 9-44 0Z" fill={ink} />
      <path d="M23 33v7l9 8 9-8v-7" fill={paper} />
      <path d="m25 35 4 1m10-1-4 1m-7 6h8" />
      <path d="m14 52 8-11 10 7 10-7 8 11" fill={accent} />
      <path d="m24 44 8 9 8-9m-10 3 2-2 2 2-2 5Z" fill={brass} />
    </>
  ),
  detective: (
    <>
      <path d="m40 40 12 12" stroke={accent} strokeWidth="7" />
      <circle cx="28" cy="28" r="17" fill={paper} strokeWidth="3" />
      <path d="M17 28s5-7 11-7 11 7 11 7-5 7-11 7-11-7-11-7Z" stroke={accent} />
      <circle cx="28" cy="28" r="4" fill={accent} stroke={accent} />
      <path d="M17 19a13 13 0 0 1 8-4" stroke={brass} strokeWidth="2.5" />
      <path d="m44 45 4 4" stroke={paper} />
    </>
  ),
  doctor: (
    <>
      <path d="M24 23v-8h16v8" stroke={brass} strokeWidth="3" />
      <rect x="12" y="23" width="40" height="28" rx="5" fill={paper} strokeWidth="2.5" />
      <path d="M28 28h8v7h7v8h-7v7h-8v-7h-7v-8h7Z" fill={accent} stroke="none" />
      <path d="M13 29h5m28 0h5M13 46h5m28 0h5" stroke={brass} />
    </>
  ),
  sniper: (
    <>
      <circle cx="29" cy="29" r="17" fill={paper} strokeWidth="2.7" />
      <circle cx="29" cy="29" r="9" stroke={accent} strokeWidth="2.4" />
      <path d="M29 8v11m0 20v11M8 29h11m20 0h11" strokeWidth="3" />
      <circle cx="29" cy="29" r="2.2" fill={accent} stroke="none" />
      <path d="m39 49 7-13 6-3 1 7-7 13Z" fill={brass} />
      <path d="m42 44 7 4m-3-12 7 4" stroke={paper} />
    </>
  ),
  guardian: (
    <>
      <path d="m32 11 20 8v13c0 12-20 23-20 23S12 44 12 32V19Z" fill={paper} strokeWidth="2.5" />
      <path d="m18 33 14-12 14 12" stroke={accent} strokeWidth="3.5" />
      <path d="M21 31v13l11 6 11-6V31" stroke={accent} />
      <path d="M28 47V35h8v12" fill={accent} stroke={accent} />
      <path d="m24 19 8-3 8 3" stroke={brass} />
    </>
  ),
  prosecutor: (
    <>
      <path d="M13 12h25l10 10v30H13Z" fill={paper} />
      <path d="M38 12v11h10M20 22h10m-10 7h14" stroke={accent} />
      <circle cx="24" cy="40" r="7" fill={accent} stroke={accent} />
      <path d="m20 45-1 7 5-3 5 3-1-7" fill={brass} stroke={brass} />
      <path d="m35 46 3-12 11-14 6 5-11 14Z" fill={ink} stroke={paper} />
      <path d="m35 46 8-9m-5-3 6 5m5-19 6 5" stroke={brass} />
    </>
  ),
  trickster: (
    <>
      <g transform="rotate(-16 25 32)">
        <rect x="12" y="14" width="25" height="36" rx="3" fill={ink} />
        <path d="M16 30s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6Z" fill={paper} stroke={paper} />
        <circle cx="25" cy="30" r="3" fill={accent} stroke="none" />
      </g>
      <g transform="rotate(14 39 34)">
        <rect x="27" y="17" width="24" height="36" rx="3" fill={paper} />
        <path d="m39 26 7 9-7 9-7-9Z" fill={accent} stroke={accent} />
        <path d="m39 26 7 9-7 9Z" fill={ink} stroke="none" />
        <path d="M32 22h2m10 26h2" stroke={brass} />
      </g>
    </>
  ),
  destroyer: (
    <>
      <path d="m11 18 19-4 6 31-19 4Z" fill={paper} />
      <path d="m34 17 19 4-6 31-19-4Z" fill={paper} />
      <circle cx="23" cy="27" r="4" fill={ink} stroke="none" />
      <path d="m17 41 1-6 5-3 6 2 2 5Z" fill={ink} stroke="none" />
      <circle cx="42" cy="30" r="4" fill={ink} stroke="none" />
      <path d="m35 43 3-6 5-2 5 4-1 6Z" fill={ink} stroke="none" />
      <path d="m36 10-11 22h9l-6 22 16-26H33Z" fill={accent} stroke={paper} strokeWidth="1.5" />
      <path d="m10 12 4 3m39-3-4 3M10 49l4-2m39 6-3-3" stroke={brass} />
    </>
  ),
  werewolf: (
    <>
      <path d="m13 14 12 9 7-5 7 5 12-9-3 18 3 9-11 5-8 10-8-10-11-5 3-9Z" fill={accent} />
      <path d="m19 31 9 3-6 4Zm26 0-9 3 6 4Z" fill={paper} stroke={paper} />
      <path d="m26 41 6-4 6 4-6 7Zm-1 4 2 6m12-6-2 6" fill={paper} stroke={paper} />
      <path d="m16 20 3 9m29-9-3 9M32 47v6" />
    </>
  ),
  seer: (
    <>
      <circle cx="32" cy="29" r="18" fill={paper} strokeWidth="2.5" />
      <path d="M20 29s5-7 12-7 12 7 12 7-5 7-12 7-12-7-12-7Z" fill={accent} />
      <circle cx="32" cy="29" r="4" fill={paper} stroke="none" />
      <path d="m20 45 4 7h16l4-7M19 53h26" fill={accent} strokeWidth="2.5" />
      <path d="M21 21a12 12 0 0 1 8-5m17-4v6m-3-3h6" stroke={brass} />
    </>
  ),
  jester: (
    <>
      <path d="m15 32-2-15 12 8 7-14 7 14 12-8-2 15Z" fill={accent} />
      <circle cx="13" cy="14" r="3" fill={paper} />
      <circle cx="32" cy="9" r="3" fill={paper} />
      <circle cx="51" cy="14" r="3" fill={paper} />
      <path d="M18 32h28v6c0 8-14 16-14 16s-14-8-14-16Z" fill={paper} />
      <path d="m23 36 4 2m14-2-4 2m-11 6q6 7 12 0" stroke={accent} strokeWidth="2.5" />
      <path d="M17 31h30" strokeWidth="3" />
    </>
  ),
  negotiator: (
    <>
      <path d="m10 28 8-10 10 6 8-3 17 12-10 16-12 3-14-13Z" fill={paper} />
      <path d="m10 28 8-10 7 5-10 15Z" fill={accent} />
      <path d="m53 31-7-10-11 0-12 10 5 5 9-6 10 9Z" fill={surface} />
      <path d="m28 44 5 5m1-10 7 7m-1-12 7 7m-23-3-5 6m9-2-5 6" />
      <path d="M31 12v4m-9-3 2 4m18-4-2 4" stroke={accent} />
    </>
  ),
  commander: (
    <>
      <path d="m32 11 19 8-4 25-15 10-15-10-4-25Z" fill={paper} />
      <path d="m32 17 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill={accent} stroke={accent} />
      <path d="m22 38 10 6 10-6m-17 8 7 4 7-4" strokeWidth="2.7" />
    </>
  ),
  priest: (
    <>
      <path d="M13 24q9-4 19 0 10-4 19 0v27q-9-4-19 0-10-4-19 0Z" fill={paper} />
      <path d="M32 24v27m-13-19h7m-7 7h7m12-7h7m-7 7h7" stroke={accent} />
      <path d="M32 11v11m-5-7h10" stroke={brass} strokeWidth="3" />
      <path d="M11 19v-4m42 4v-4" stroke={brass} />
    </>
  ),
  thief: (
    <>
      <path d="M17 30c0-13 6-19 15-19s15 6 15 19l6 20H11Z" fill={accent} />
      <path d="M22 29c3-7 17-7 20 0v10c0 8-10 12-10 12S22 47 22 39Z" fill={paper} />
      <path d="M21 31h22v9H21Z" fill={ink} />
      <path d="m25 35 3 1m11-1-3 1" stroke={paper} />
      <path d="M29 46h6M18 50l6-7m22 7-6-7" />
    </>
  ),
  knight: (
    <>
      <path d="M18 29c0-10 6-17 14-17s14 7 14 17v16l-14 8-14-8Z" fill={paper} />
      <path d="M32 12v41M18 29h28v12l-14 7-14-7Z" fill={accent} />
      <path d="M23 33v5m6-5v8m6-8v8m6-8v5" stroke={paper} />
      <path d="M27 14 32 8l5 6" />
    </>
  ),
  witch: (
    <>
      <path d="m18 40 13-28 7 8-1 10 9 10Z" fill={accent} />
      <path d="M10 42c12-7 32-7 44 0-8 10-36 10-44 0Z" fill={paper} />
      <path d="m21 32 20 2" stroke={paper} strokeWidth="4" />
      <path d="m45 14 2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1Z" fill={accent} stroke={accent} strokeWidth="1.3" />
    </>
  ),
  lover: (
    <>
      <path d="M32 48 14 31c-12-13 7-25 18-12 11-13 30-1 18 12Z" fill={accent} />
      <path d="M22 29a6 6 0 0 1 8-3l6 4m-12 7 5 4m3-10 4 3m-6 2 4 3" stroke={paper} />
      <path d="m11 46 42-27m-5 0h5v5M13 42l4 6" stroke={ink} strokeWidth="2.7" />
    </>
  ),
  merchant: (
    <>
      <path d="m24 13 8 5 8-5-4 12c8 7 15 13 13 20-3 10-31 10-34 0-2-7 5-13 13-20Z" fill={paper} />
      <path d="M24 25h16" strokeWidth="4" />
      <circle cx="32" cy="39" r="8" fill={accent} />
      <path d="m32 34 4 5-4 5-4-5Z" stroke={paper} />
      <path d="M14 48h8m23 0h5" />
    </>
  ),
  journalist: (
    <>
      <path d="M15 14h30v36H15Z" fill={paper} />
      <path d="M45 22h6v24a4 4 0 0 1-4 4H19" />
      <path d="M21 21h18M21 43h18M34 28h5m-5 6h5" />
      <path d="M21 28h8v9h-8Z" fill={accent} stroke={accent} />
      <path d="m11 19-3 4v23a4 4 0 0 0 4 4h7" stroke={accent} />
    </>
  ),
  independent: (
    <>
      <circle cx="32" cy="32" r="18" fill={paper} />
      <path d="m32 13 5 14 14 5-14 5-5 14-5-14-14-5 14-5Z" fill={accent} />
      <path d="m32 23 4 9-4 9-4-9Z" fill={paper} stroke={paper} />
      <path d="M32 8v3m0 42v3M8 32h3m42 0h3" />
    </>
  ),
  card: (
    <>
      <path d="m18 17-5 2v30a4 4 0 0 0 4 4h22l3-5" fill={surface} />
      <rect x="21" y="11" width="29" height="38" rx="4" fill={paper} />
      <path d="m35 22 7 9-7 9-7-9Z" fill={accent} stroke={accent} />
      <path d="M27 17h2m13 26h2" />
    </>
  ),
};
