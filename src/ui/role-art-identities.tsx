import { accent, ink, paper, surface, brass } from './role-art-palette';

/** Original symbolic portraits and objects. They identify names, not abilities.
 * All shapes are fixed local geometry; no imported SVG or publisher artwork. */
export const identityArtwork = {
  don: (
    <>
      <path d="M17 28 22 14h20l5 14Z" fill={accent} />
      <path d="M10 29q22 10 44 0M21 34v8l11 10 11-10v-8" fill={paper} />
      <path d="M23 34h6m6 0h6m-12 8 6 0M16 51l7-7m25 7-7-7" />
      <path d="m38 40 15-3 1 4-16 3Z" fill={brass} />
      <path d="m51 29 2-3-2-3" stroke={brass} />
    </>
  ),
  capone: (
    <>
      <path d="m16 27 6-14h20l6 14M10 29h44" fill={ink} />
      <path d="M20 31v12l12 9 12-9V31" fill={paper} />
      <path d="M18 23h30" stroke={brass} strokeWidth="4" />
      <path d="M25 35h4m6 0h4m-11 7h8m-11 8-7 3m21-3 7 3" />
      <path d="m36 41 15 2-1 4-15-2Z" fill={accent} />
      <path d="M23 39v4" stroke={accent} />
    </>
  ),
  illusionist: (
    <>
      <path d="M19 18h26l-3 20H22Z" fill={accent} />
      <path d="M12 39q20-7 40 0-6 10-34 0Z" fill={paper} />
      <path d="M21 27h22" stroke={brass} strokeWidth="4" />
      <path d="m19 51 28-31" stroke={ink} strokeWidth="4" />
      <path d="m43 24 4-4M12 17l3 3m0-9v5m37 30-3 3m6-3h-4" stroke={brass} />
      <path d="m29 9 2 4 4 1-4 2-2 4-2-4-4-2 4-1Z" fill={brass} stroke={brass} />
    </>
  ),
  bomber: (
    <>
      <circle cx="31" cy="36" r="16" fill={ink} />
      <path d="m30 21 4-8 8 3-4 8Z" fill={accent} />
      <path d="m39 15 5-5 6 4" stroke={brass} strokeWidth="3" />
      <path d="m48 8 1-4m5 8 4-1m-7 7 3 3" stroke={accent} />
      <path d="M22 32a9 9 0 0 1 7-5" stroke={paper} strokeWidth="3" />
      <path d="m26 43 10 0" stroke={brass} />
    </>
  ),
  professional: (
    <>
      <path d="m17 49 8-12h14l8 12Z" fill={accent} />
      <path d="M22 25a10 10 0 0 1 20 0v9l-10 10-10-10Z" fill={paper} />
      <path d="M20 26h24v6H20Z" fill={ink} />
      <path d="m27 43 5 10 5-10" fill={paper} />
      <path d="m30 45 2-3 2 3-2 6Z" fill={ink} />
      <path d="M18 17h28m-7-4 5 4-5 4" stroke={brass} />
    </>
  ),
  gunner: (
    <>
      <path d="m12 18 31 0v7H24l-3 9H11Z" fill={ink} />
      <path d="m39 18 13 0v5H39Z" fill={brass} />
      <path d="M24 25v8h10v-8" />
      <path d="m29 18 0-5M18 42h6v10h-6zm12-4h6v14h-6zm12 4h6v10h-6z" fill={accent} />
      <path d="M18 47h6m6-3h6m6 3h6" stroke={paper} />
    </>
  ),
  bodyguard: (
    <>
      <path d="M13 52v-7l11-9h16l11 9v7Z" fill={ink} />
      <path d="M22 18q10-9 20 0v15L32 42 22 33Z" fill={paper} />
      <path d="M21 22h9v6h-9Zm13 0h9v6h-9Zm-4 2h4" fill={accent} />
      <path d="M45 23h4v12l-5 4m-1-1h3M25 40l7 13 7-13" stroke={brass} />
      <path d="m30 43 2-2 2 2-2 6Z" fill={paper} stroke="none" />
    </>
  ),
  ocean: (
    <>
      <path d="M12 13h39v39H12Z" fill={ink} />
      <path d="m18 18 24-5v39l-24-4Z" fill={paper} />
      <path d="M12 23h6m-6 19h6M46 22v21" stroke={brass} strokeWidth="3" />
      <circle cx="30" cy="33" r="9" fill={accent} />
      <path d="M30 25v16m-7-12 14 8m0-8-14 8" stroke={paper} />
      <circle cx="30" cy="33" r="2.5" fill={brass} stroke={brass} />
    </>
  ),
  zodiac: (
    <>
      <circle cx="32" cy="32" r="20" fill={ink} />
      <circle cx="32" cy="32" r="14" stroke={brass} />
      <path d="M32 9v11m0 24v11M9 32h11m24 0h11" stroke={accent} strokeWidth="3" />
      <path d="m23 23 18 18m0-18L23 41" stroke={paper} />
      <circle cx="32" cy="32" r="5" fill={accent} />
    </>
  ),
  armored: (
    <>
      <path d="m21 13 11 5 11-5 8 15-7 5v18H20V33l-7-5Z" fill={ink} />
      <path d="m23 19 9 5 9-5 3 20-12 11-12-11Z" fill={paper} />
      <path d="M32 24v24m-10-17 10 5 10-5m-20 7 10 5 10-5" stroke={accent} />
    </>
  ),
  executioner: (
    <>
      <path d="m18 50 27-36" stroke={ink} strokeWidth="5" />
      <path d="M30 14q13 3 23 15L40 42q0-13-16-16Z" fill={accent} />
      <path d="m41 20 7 7-7 8" stroke={paper} />
      <path d="M11 50h26v5H11Z" fill={brass} />
    </>
  ),
  informant: (
    <>
      <path d="M25 18a12 12 0 0 1 18 9c0 7-8 8-8 15-1 7-10 6-10 0" fill={paper} />
      <path d="M29 23a7 7 0 0 1 8 5c0 4-5 4-6 9" stroke={accent} />
      <path d="m11 28 9 4-9 4m0-15 8 3m-8 19 8-3M42 44l9-8m-1 9 5-5" stroke={brass} />
      <path d="M13 51h24" />
    </>
  ),
  armorer: (
    <>
      <path d="M12 35h33l8 8H37v9H22v-9H12Z" fill={ink} />
      <path d="M14 35v-7h20v7" fill={paper} />
      <path d="m26 14 6-6 17 13-6 8Z" fill={accent} />
      <path d="m34 24-8 12" stroke={brass} strokeWidth="5" />
      <path d="M19 49h21M42 11l4-4m6 8 4-1" stroke={brass} />
    </>
  ),
  apothecary: (
    <>
      <path d="M24 12h16v6l-4 3v7c9 5 12 11 9 18-4 9-22 9-26 0-3-7 0-13 9-18v-7l-4-3Z" fill={paper} />
      <path d="M20 36h24q5 15-12 15T20 36Z" fill={accent} />
      <path d="M32 43V27m0 7q-12-1-10-9 10-1 10 9m0 5q11-3 11-11-9 0-11 11" stroke={brass} />
      <path d="M24 12h16" strokeWidth="4" />
    </>
  ),
  suspect: (
    <>
      <path d="M14 12h36v42H14Z" fill={paper} />
      <path d="M20 19h24M20 46h9m7 0h8" stroke={brass} />
      <path d="M22 39c1-6 4-8 10-8s9 2 10 8" fill={surface} />
      <circle cx="32" cy="27" r="6" fill={ink} />
      <path d="M40 27c0-5 7-5 7 0 0 3-4 2-4 6m0 4h.1" stroke={accent} strokeWidth="2.6" />
    </>
  ),
  heir: (
    <>
      <path d="m14 23 10 6 8-14 8 14 10-6-4 21H18Z" fill={accent} />
      <path d="M18 38h28m-23 7h18" stroke={brass} strokeWidth="3" />
      <path d="m32 28 4 5-4 5-4-5Z" fill={paper} />
      <path d="M20 52h24M15 13l3 3m31-3-3 3" stroke={brass} />
    </>
  ),
  elder: (
    <>
      <path d="M17 25q15-19 30 0" fill={accent} />
      <path d="M13 27h38M21 30v11l11 11 11-11V30" fill={paper} />
      <path d="m23 38 9 6 9-6-3 12H26Z" fill={ink} />
      <path d="M25 32h4m6 0h4M48 36v18m-3-17q4-5 6 0" stroke={brass} />
    </>
  ),
  lawyer: (
    <>
      <path d="M13 27h38v24H13Z" fill={ink} />
      <path d="M25 27v-6h14v6" stroke={brass} />
      <path d="M13 35h38M28 34h8v5h-8Z" fill={paper} />
      <path d="M31 9v11m-10-7h20m-16 0-5 8h10Zm12 0-5 8h10Z" fill={accent} />
    </>
  ),
  matador: (
    <>
      <path d="M18 16q9-5 18 0l-1 12 17 22q-21 6-35-4l10-18Z" fill={accent} />
      <path d="m31 25 14 16M23 35l-3 14m10-14-1 16" stroke={paper} />
      <path d="m44 13-25 37" stroke={brass} strokeWidth="3" />
      <path d="m39 13 5-3 2 5M13 14l-4 6 8 2" fill={ink} />
    </>
  ),
  watson: (
    <>
      <path d="M17 22h30m-25-1v-6q10-8 20 0v6" fill={accent} />
      <path d="M23 25v12l9 8 9-8V25" fill={paper} />
      <path d="m27 34 5-3 5 3m-12-7h4m6 0h4M23 44l9 9 9-9" />
      <path
        d="M12 27v9a7 7 0 0 0 14 0v-4m-14-5v-3m14 8v-3M19 44v4a7 7 0 0 0 14 0"
        stroke={brass}
        strokeWidth="2.5"
      />
      <circle cx="46" cy="43" r="6" fill={accent} />
      <circle cx="46" cy="43" r="2" fill={paper} stroke="none" />
      <path d="M46 49q-2 6-8 4" stroke={brass} />
    </>
  ),
  leon: (
    <>
      <path d="M19 25a13 13 0 0 1 26 0v12L32 48 19 37Z" fill={paper} />
      <circle cx="25" cy="29" r="6" fill={ink} />
      <circle cx="39" cy="29" r="6" fill={ink} />
      <path d="M31 29h2m-12-9h22M28 41h8" />
      <path d="m12 45 13 0-2 9h-9Z" fill={accent} />
      <path d="M18 45V33m0 7q-8 0-7-7 8 0 7 7m0-3q9 0 8-7-8 0-8 7" fill={brass} />
    </>
  ),
  kane: (
    <>
      <path d="M14 32h36l4 17H10Z" fill={ink} />
      <path d="M22 14h22v23H22Z" fill={paper} />
      <path d="M27 20h12m-12 5h12m-12 5h8" stroke={accent} />
      <path d="M17 40h30m-28 5h26M18 52h28" stroke={brass} />
      <circle cx="16" cy="30" r="5" fill={accent} />
    </>
  ),
  constantine: (
    <>
      <path d="m19 48 5-27 8-9 8 9 5 27Z" fill={ink} />
      <path d="m24 23 8 11 8-11-4 25h-8Z" fill={paper} />
      <path d="M32 32v19m-6-11h12" stroke={brass} strokeWidth="3" />
      <path d="M14 43h6v11h-6Zm0-5q3-8 6 0" fill={accent} />
      <path d="M46 16l5 5m-1-9 5 5" stroke={brass} />
    </>
  ),
  nostradamus: (
    <>
      <circle cx="32" cy="31" r="18" fill={paper} />
      <ellipse cx="32" cy="31" rx="8" ry="18" stroke={accent} />
      <ellipse cx="32" cy="31" rx="18" ry="6" stroke={accent} />
      <path d="M32 10v43M11 31h42M22 54h20m-23-7 26-32" stroke={brass} />
      <path d="m46 9 2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1Z" fill={brass} stroke="none" />
    </>
  ),
  pirate: (
    <>
      <path d="m12 25 8-13 12 8 12-8 8 13-20 7Z" fill={ink} />
      <path d="M20 31v13l12 10 12-10V31" fill={paper} />
      <path d="M22 31l20 10M36 32h8v7h-8Z" fill={accent} />
      <path d="m27 49-2 5m14-5 2 5M29 41h6" stroke={brass} />
      <circle cx="17" cy="38" r="4" stroke={brass} />
      <path d="m31 22 2-3 2 3-2 3Z" fill={paper} />
    </>
  ),
  sherlock: (
    <>
      <path d="M18 26V17q14-12 28 0v9M12 27h40" fill={accent} />
      <path d="M25 12v14m14-14v14" stroke={brass} />
      <path d="M22 31v10l10 10 11-10v-9" fill={paper} />
      <path d="M27 34h5m-2 8h7" />
      <path d="M39 41h10v-8h5v8q0 7-15 7Z" fill={ink} />
    </>
  ),
  nato: (
    <>
      <path d="m14 16 13 0v14H14Zm23 18h13v14H37Z" fill={accent} />
      <path d="M19 21h3v4h-3m23 15h3v3h-3" stroke={paper} />
      <path d="M32 10v44M10 32h44" stroke={brass} />
      <circle cx="32" cy="32" r="19" />
      <path d="m38 16 9 9m-31 14 9 9" strokeWidth="3" />
    </>
  ),
  swindler: (
    <>
      <path d="M16 25q16-12 32 0l-3 20-13 8-13-8Z" fill={paper} />
      <path d="m14 26 13 7 5-3 5 3 13-7-3 12-10 2-5-5-5 5-10-2Z" fill={accent} />
      <path d="M27 45q6-4 12 0M21 16l7 2m8 0 7-2" />
      <path d="m10 49 8-3m30 0 6 4" stroke={brass} />
    </>
  ),
  researcher: (
    <>
      <path d="m18 15 6-5 13 13-7 7Z" fill={accent} />
      <path d="m30 28 7 9M32 22a15 15 0 0 1 8 27H19m5-11h18M26 49v5m-10 0h34" />
      <circle cx="36" cy="30" r="5" fill={brass} />
      <path d="M17 37h11v6H17Z" fill={paper} />
      <path d="m19 18-5 5" strokeWidth="4" />
    </>
  ),
  invulnerable: (
    <>
      <path d="m32 11 20 10-7 23-13 11-13-11-7-23Z" fill={ink} />
      <path d="m32 17 13 7-5 17-8 7-8-7-5-17Z" fill={paper} />
      <path d="m27 24-3 10 9-3-1 12 9-14-10 4 3-9" fill={accent} />
      <path d="m8 12 7 6m35 27 6 7" stroke={brass} />
    </>
  ),
  interrogator: (
    <>
      <path d="M41 10v8m-9 8 9-8 10 8Z" fill={accent} strokeWidth="2.5" />
      <path d="m34 30-5 8m14-8 4 8" stroke={brass} />
      <path d="M18 29h14v14H18Z" fill={paper} strokeWidth="2.5" />
      <path d="M15 43h22m-18 1-3 10m16-10 3 10" strokeWidth="3" />
      <path d="M20 18c0-6 9-6 9 0 0 3-5 3-5 7m0 3h.1" stroke={accent} strokeWidth="2.8" />
      <path d="M39 44h12m-6 0v9" stroke={brass} strokeWidth="2.5" />
    </>
  ),
  rebel: (
    <>
      <path d="M19 20c0-10 26-10 26 0v12l-13 20-13-20Z" fill={paper} />
      <path d="m16 27 16 8 16-8-4 17-12 9-12-9Z" fill={accent} />
      <path d="M24 23h5m6 0h5M20 40l12 5 12-5" stroke={ink} />
      <path d="m47 30 6 7-6 4m-1-12 9-1" stroke={brass} />
    </>
  ),
  hacker: (
    <>
      <path d="M14 14h36v29H14Z" fill={ink} />
      <path d="M19 19h26v18H19Z" fill={surface} />
      <path d="m27 23-5 5 5 5m10-10 5 5-5 5m-5-10-3 10" stroke={accent} />
      <path d="m14 43-5 8h46l-5-8ZM27 47h10" fill={paper} />
      <path d="M20 11h6m13 0h5" stroke={brass} />
    </>
  ),
  guide: (
    <>
      <path d="m12 18 13-6 14 6 13-6v35l-13 6-14-6-13 6Z" fill={paper} />
      <path d="M25 12v35m14-29v35" stroke={brass} />
      <path d="m17 37 6-8 10 8 12-13" stroke={accent} strokeDasharray="3 4" />
      <path d="M46 17c-8 0-8 10 0 16 8-6 8-16 0-16Z" fill={accent} />
      <circle cx="46" cy="23" r="2" fill={paper} stroke="none" />
    </>
  ),
  minelayer: (
    <>
      <path d="M14 38c0-21 36-21 36 0v7H14Z" fill={ink} />
      <path d="M9 46h46M25 23v-6h14v6" stroke={brass} strokeWidth="3" />
      <path d="m32 28 8 12H24Z" fill={accent} />
      <path d="M32 32v3m0 3h.1" stroke={paper} />
      <path d="M15 18l-4-4m38 4 4-4M24 53h16" stroke={accent} />
    </>
  ),
  soldier: (
    <>
      <path d="M15 30c0-25 34-25 34 0M11 31h42" fill={accent} />
      <path d="M22 34v10l10 9 10-9V34" fill={paper} />
      <path d="M23 32v10m18-10v10M27 47h10" />
      <path d="m27 17 5-4 5 4-5 7Z" fill={brass} />
      <path d="M17 46h6m18 0h6" stroke={brass} />
    </>
  ),
  hostagetaker: (
    <>
      <rect x="11" y="15" width="18" height="28" rx="9" fill={paper} />
      <rect x="35" y="23" width="18" height="28" rx="9" fill={accent} />
      <path d="m26 33 12 0m-11 5 9 0" strokeWidth="4" />
      <path d="M20 15v-5m24 41v5M16 24h8m16 8h8" stroke={brass} />
      <path d="M20 34v3m24 4v3" />
    </>
  ),
  commando: (
    <>
      <path d="M17 24q2-16 23-12l9 10-4 7H17Z" fill={accent} />
      <path d="M20 31v10l12 12 12-12V31" fill={paper} />
      <path d="m23 37 5 2m13-2-5 2m-9 8h10" />
      <path d="M19 19h17m-13 7h21" stroke={brass} />
      <path d="m40 14 3 5-3 5-3-5Z" fill={brass} />
      <path d="m14 42 7 4m22 0 7-4" />
    </>
  ),
  watchman: (
    <>
      <path d="M24 19v-4a8 8 0 0 1 16 0v4" stroke={brass} strokeWidth="2.5" />
      <path d="M18 22h28l-4-5H22Z" fill={accent} />
      <path d="m22 23-4 26h28l-4-26Z" fill={paper} />
      <path d="M18 51h28M25 25l-3 21m17-21 3 21" stroke={ink} strokeWidth="2.5" />
      <path d="M32 28c-1 7-6 8-6 12a6 6 0 0 0 12 0c0-3-2-7-6-12Z" fill={accent} stroke="none" />
      <path d="M10 29l4 2m36 0 4-2M10 42l4-1m36 0 4 1" stroke={brass} />
    </>
  ),
  consort: (
    <>
      <path d="M32 28C16 23 14 11 23 13q8-8 13 2 12-3 12 7c4 8-9 13-16 6Z" fill={accent} />
      <path
        d="m25 21 7 7 7-8m-7 8 0 25m0-10q-12 0-14-10 10 0 14 10m0 5q12 0 14-10-10 0-14 10"
        stroke={brass}
      />
      <path d="M18 50h10m11 0h10" />
      <circle cx="32" cy="21" r="4" fill={paper} />
    </>
  ),
  ninja: (
    <>
      <path d="M17 28a15 15 0 0 1 30 0v17L32 54 17 45Z" fill={ink} />
      <path d="m17 28 30 0-3 10H20Z" fill={paper} />
      <path d="m22 33 6 2m14-2-6 2" stroke={accent} />
      <path d="m47 26 9 9-7 4m-2-9 10-5" stroke={accent} strokeWidth="3" />
      <path d="m12 16 40 35M15 11l-6 9" stroke={brass} />
    </>
  ),
  terrorist: (
    <>
      <rect x="14" y="26" width="8" height="26" rx="2" fill={accent} />
      <rect x="23" y="23" width="8" height="29" rx="2" fill={accent} />
      <rect x="32" y="25" width="8" height="27" rx="2" fill={accent} />
      <rect x="41" y="27" width="8" height="25" rx="2" fill={accent} />
      <path d="M12 35h39v9H12Z" fill={ink} />
      <path d="M25 34h13v11H25Z" fill={paper} />
      <path d="M29 38v3m5-3v3M27 23v-7q12-11 17 0" stroke={brass} />
    </>
  ),
  zahhak: (
    <>
      <path d="M21 25q11-16 22 0v16L32 53 21 41Z" fill={ink} />
      <path d="m21 23-3-12 9 7 5-10 5 10 9-7-3 12Z" fill={brass} />
      <path
        d="M20 41C5 39 7 24 15 27s5 12-2 7m31 7c15-2 13-17 5-14s-5 12 2 7"
        stroke={accent}
        strokeWidth="4"
      />
      <path d="M26 29h3m6 0h3m-9 12h6" stroke={paper} />
    </>
  ),
  owl: (
    <>
      <path d="m15 16 14 6 3-3 3 3 14-6-2 26-15 13-15-13Z" fill={accent} />
      <circle cx="24" cy="31" r="8" fill={paper} />
      <circle cx="40" cy="31" r="8" fill={paper} />
      <circle cx="24" cy="31" r="3" fill={ink} />
      <circle cx="40" cy="31" r="3" fill={ink} />
      <path d="m28 39 4 7 4-7m-11 7 7 5 7-5" fill={brass} />
    </>
  ),
  afrasiab: (
    <>
      <path d="m19 26 1-11 9 5 3-11 3 11 9-5 1 11Z" fill={ink} />
      <path d="M20 29v12l12 13 12-13V29" fill={paper} />
      <path d="m23 35 6-3m12 3-6-3m-10 11 7 6 7-6" stroke={accent} />
      <path d="M15 25h34m-17 4v11" stroke={brass} />
    </>
  ),
  simurgh: (
    <>
      <path d="m32 25 9-14 6 3-8 14 16-3-6 16-14 2-3 13-3-13-14-2-6-16 16 3-8-14 6-3Z" fill={accent} />
      <path d="m13 30 15 7m-11 1 11 3m23-11-15 7m11 1-11 3M30 27l4-4 7 1-5 5" stroke={brass} />
      <path d="M31 36v12m4-16 2-2" stroke={paper} />
    </>
  ),
  jamasp: (
    <>
      <path d="M12 29q10-5 20 1 10-6 20-1v23q-10-5-20-1-10-4-20 1Z" fill={paper} />
      <path d="M32 30v21m-15-14 10 1m-10 6 10 1m10-8 10-1m-10 8 10-1" stroke={accent} />
      <path d="m32 9 3 7 8 1-6 5 2 7-7-4-7 4 2-7-6-5 8-1Z" fill={brass} />
    </>
  ),
  kaveh: (
    <>
      <path d="M18 12v43" strokeWidth="4" />
      <path d="m19 13 28 0-6 12 6 12H19Z" fill={accent} />
      <path d="m25 18 10 0v14H25Z" fill={paper} />
      <path d="M22 47h28l4 6H21Z" fill={ink} />
      <path d="m38 31 6 5-9 11-6-5Z" fill={brass} />
    </>
  ),
  rostam: (
    <>
      <path d="M18 27c-6-10 1-18 9-14 3-5 7-5 10 0 8-4 15 4 9 14l-2 17-12 11-12-11Z" fill={brass} />
      <path d="M22 25h20v17L32 50 22 42Z" fill={paper} />
      <path d="m18 21 7 4m21-4-7 4M27 34h3m4 0h3m-11 7 6 4 6-4" stroke={ink} />
      <path d="M32 13v12m-7-9v7m14-7v7" stroke={accent} />
    </>
  ),
  arash: (
    <>
      <path d="M17 12q38 20 0 40" stroke={accent} strokeWidth="3" />
      <path d="m17 12 12 20-12 20" stroke={brass} />
      <path d="M10 32h44m-7-7 7 7-7 7M12 27l6 5-6 5" strokeWidth="3" />
      <path d="m30 16 5-5m4 12 7-3" stroke={brass} />
    </>
  ),
  hannibal: (
    <>
      <path d="M19 24q13-20 26 0v21l-13 10-13-10Z" fill={paper} />
      <path d="m18 30 28 0-3 17-11 6-11-6Z" fill={ink} />
      <path d="M23 35h18m-18 6h18m-15-8v11m6-11v13m6-13v11" stroke={brass} />
      <path d="m24 25 5 2m11-2-5 2" stroke={accent} />
      <path d="M15 33h4m26 0h4" />
    </>
  ),
  shadow: (
    <>
      <path d="m18 30 7-17h15l6 17M12 31h39" fill={ink} />
      <path d="M23 34v10l9 8 10-8V34" fill={accent} />
      <path d="m36 10 5 12-6 10 7 12-7 11h14l6-12-6-11 6-13-9-9Z" fill={surface} stroke="none" />
      <path d="M26 36h4m-7 13-8 5" stroke={brass} />
    </>
  ),
  hero: (
    <>
      <path d="M20 13h24l-2 15 11 23-21-7-21 7 11-23Z" fill={accent} />
      <path d="m32 18 4 8 9 1-7 6 2 10-8-5-8 5 2-10-7-6 9-1Z" fill={brass} />
      <path d="m27 27 5 2 5-2-2 7h-6Z" fill={paper} />
    </>
  ),
  avenger: (
    <>
      <path d="m19 12 17 17-7 7-17-17ZM45 12 28 29l7 7 17-17Z" fill={paper} />
      <path d="m23 35 14 14m4-14L27 49" strokeWidth="5" />
      <path d="m15 30 19 19m-4-34 19 19" stroke={accent} strokeWidth="3" />
      <path d="m32 9 2 5m17 30 4 3m-42 0-4 3" stroke={brass} />
    </>
  ),
  architect: (
    <>
      <path d="m14 51 18-38 18 38Z" fill={paper} />
      <path d="m24 43 8-17 8 17Z" fill={surface} />
      <path d="m17 45 4 2m0-10 4 2m0-11 4 2" stroke={accent} />
      <path d="m19 12 29 38" stroke={ink} strokeWidth="4" />
      <path d="m16 10 6 1-3 4Z" fill={brass} />
      <path d="M11 55h42" stroke={brass} />
    </>
  ),
  ranger: (
    <>
      <path d="m32 12 6 10 12 3-8 10 1 13-11-4-11 4 1-13-8-10 12-3Z" fill={ink} />
      <circle cx="32" cy="32" r="10" fill={paper} />
      <path d="M32 18v8m0 12v8M18 32h8m12 0h8" stroke={brass} />
      <circle cx="32" cy="32" r="3" fill={accent} />
    </>
  ),
  fan: (
    <>
      <path d="M15 34h12l22-14v31L27 39H15Z" fill={accent} />
      <path d="m22 40 6 13h9l-7-13" fill={paper} />
      <path d="M49 28h5v15h-5M16 20l3 4m9-11v6m11-4-3 4" stroke={brass} />
      <path d="M22 29v11m21-16v23" stroke={paper} />
    </>
  ),
  lecter: (
    <>
      <path d="M20 17q12-10 24 0v25L32 52 20 42Z" fill={paper} />
      <path d="m19 29 13-3 13 3-2 15-11 9-11-9Z" fill={accent} />
      <path d="M25 22h4m6 0h4m-16 8-4-4m26 4 4-4" />
      <path d="M24 35h16m-14-5v14m6-15v17m6-16v14" stroke={paper} strokeWidth="2.5" />
      <path d="M12 16v14m-3-14v8h6v-8m-3 14v21M51 16v35m0-35q-6 10 0 16" stroke={brass} />
    </>
  ),
  survivor: (
    <>
      <path d="m32 12 18 7-3 25-15 10-15-10-3-25Z" fill={paper} />
      <path d="M16 33h10l4-12 6 23 4-11h8" stroke={accent} strokeWidth="3" />
      <path d="m21 17 5 2m17 0-5 2M28 48h8" stroke={brass} />
    </>
  ),
  mayor: (
    <>
      <path d="m12 26 20-14 20 14Z" fill={accent} />
      <path d="M15 29h34v21H15Z" fill={paper} />
      <path d="M22 31v16m10-16v16m10-16v16M11 52h42" strokeWidth="3" />
      <circle cx="32" cy="22" r="3" fill={brass} />
      <path d="m32 9 0-5 10 2-10 3" fill={brass} />
    </>
  ),
  psychiatrist: (
    <>
      <path d="M22 49V38c-13-12-7-25 7-27 18-2 25 14 18 27h-8v11" fill={paper} />
      <path
        d="M26 20c-8 0-8 12 0 12m0-12c6-7 12-1 9 5 7-4 12 5 5 8m-14-9v13m-5-9 9 2m7-12 4 5"
        stroke={accent}
      />
      <path d="M20 53h24m-16-9h9" stroke={brass} />
    </>
  ),
  sleepwalker: (
    <>
      <path
        d="M43 12c-21-5-29 23-10 34-29 1-33-40-7-42-3 6 3 12 17 8Z"
        fill={accent}
        transform="translate(4 6) scale(.8)"
      />
      <circle cx="35" cy="31" r="6" fill={paper} />
      <path d="m31 38-5 10 8 5m0-15 8 8 8 0m-16-3-1 12M39 36l9-4" stroke={ink} strokeWidth="3" />
      <path d="m42 15 3 2-3 3h6" stroke={brass} />
    </>
  ),
  kessler: (
    <>
      <path d="m16 24 3-11h26l3 11-16 8Z" fill={ink} />
      <path d="M19 23h26" stroke={brass} strokeWidth="4" />
      <path d="M21 33v9l11 10 11-10v-9" fill={paper} />
      <path d="M25 36h5m5 0h5m-14 9 6 3 6-3" />
      <path d="M13 44h8v7h-8m30-7h8v7h-8" fill={accent} />
      <path d="m30 17 2-3 2 3-2 3Z" fill={brass} />
    </>
  ),
  reinhardt: (
    <>
      <path d="M18 23q14-18 28 0l-2 19-12 12-12-12Z" fill={paper} />
      <path d="m19 26 14-12 13 12M18 29h28" fill={ink} />
      <path d="m23 34 7 1m5 0 7-1m-14 10h8" />
      <circle cx="39" cy="35" r="7" stroke={brass} />
      <path d="m44 40 4 12M15 52l8-7" stroke={brass} />
    </>
  ),
  gestapo: (
    <>
      <path d="m17 27 6-15h18l6 15M11 29h42" fill={ink} />
      <path d="m21 33 11 7 11-7-3 20H24Z" fill={accent} />
      <path d="M26 34h12m-6 6v13" stroke={paper} />
      <path d="m17 49 6-9m24 9-6-9M19 23h26" stroke={brass} />
    </>
  ),
  pilot: (
    <>
      <path d="m32 11 5 18 18 9v6l-18-4-1 11 5 3v3l-9-2-9 2v-3l5-3-1-11-18 4v-6l18-9Z" fill={paper} />
      <path d="M32 16v34m-17-10 12-3m10 0 12 3" stroke={accent} />
      <path d="M16 15l6 2m20 0 6-2" stroke={brass} />
    </>
  ),
  curtis: (
    <>
      <path d="M16 17h32v35H16Z" fill={paper} />
      <path d="M22 12h20v10H22Z" fill={ink} />
      <circle cx="32" cy="36" r="10" fill={accent} />
      <path d="m32 28-3 8 3 8 3-8Z" fill={brass} />
      <path d="M21 47h22m-32-9h5m32 0h5" stroke={brass} />
    </>
  ),
  pascal: (
    <>
      <path d="m17 22 20-8 13 32-20 8Z" fill={paper} strokeWidth="2.5" />
      <path d="m21 31 21-8m-15 22 21-8" stroke={accent} strokeWidth="5" />
      <path d="m29 29 4 10m-6-3 9-3" stroke={brass} strokeWidth="3" />
      <ellipse cx="17" cy="25" rx="8" ry="11" fill={accent} />
      <ellipse cx="17" cy="25" rx="3" ry="5" fill={paper} />
      <path d="M10 43h10m-5-5v10" stroke={accent} strokeWidth="3" />
    </>
  ),
  rescuer: (
    <>
      <circle cx="32" cy="32" r="20" fill={accent} />
      <circle cx="32" cy="32" r="10" fill={paper} />
      <path d="m18 18 7 7m14 14 7 7m0-28-7 7M25 39l-7 7" stroke={paper} strokeWidth="7" />
      <path d="M11 15q-8 25 4 37m34-38q14 25 0 38" stroke={brass} />
    </>
  ),
  customer: (
    <>
      <path d="M19 26h28l5 24H14Z" fill={paper} />
      <path d="M26 28v-9a7 7 0 0 1 14 0v9" stroke={accent} strokeWidth="3" />
      <path d="M10 34h14v17H10Z" fill={accent} />
      <path d="M14 34v-5h6v5M27 44h16" stroke={brass} />
      <path d="m37 33 5 5-5 5-5-5Z" fill={brass} />
    </>
  ),
  'mafia-guardian': (
    <>
      <path d="m32 11 20 9-4 22-16 13-16-13-4-22Z" fill={ink} strokeWidth="2.5" />
      <path d="m18 26 8-4 6 3 6-3 8 4-3 13-7 5-4-5-4 5-7-5Z" fill={accent} />
      <path d="m23 29 6 2-3 5-4-2Zm18 0-6 2 3 5 4-2Z" fill={paper} stroke="none" />
      <path d="m20 18 12-5 12 5M32 29v7" stroke={brass} />
    </>
  ),
  assassin: (
    <>
      <path d="m13 14 19 15 19-15-5 27-14 13-14-13Z" fill={ink} />
      <path d="m20 28 9 6m15-6-9 6" stroke={paper} strokeWidth="3" />
      <path d="m29 39 3 9 3-9" stroke={accent} />
      <path d="m11 48 36-31m-1-4 6 7" stroke={brass} strokeWidth="3" />
    </>
  ),
  judge: (
    <>
      <g transform="rotate(33 33 26)">
        <path d="M21 17h26v13H21Z" fill={accent} />
        <path d="M22 15v17m23-17v17" stroke={brass} strokeWidth="3" />
        <path d="M31 31h6v22h-6Z" fill={ink} />
      </g>
      <path d="M29 47h21l3 6H26Z" fill={paper} />
      <path d="M32 44h15m-2-5 5-2m-1 6 5 1" stroke={brass} strokeWidth="2.5" />
    </>
  ),
  gravedigger: (
    <>
      <path d="M17 51V30a12 12 0 0 1 24 0v21Z" fill={paper} />
      <path d="M11 53h41M28 24v18m-6-11h12" stroke={accent} />
      <path d="M47 11v31m-5-31h10v8H42Z" fill={brass} />
      <path d="M41 40h12v7l-6 8-6-8Z" fill={ink} />
    </>
  ),
  bruiser: (
    <>
      <path d="M17 23q0-11 7-11h16q7 0 7 11v18L32 54 17 41Z" fill={paper} />
      <path d="M18 23h27m-24 7 8 2m14-2-8 2m-10 12h14" strokeWidth="3" />
      <path d="m14 48 9-7m27 7-9-7" stroke={accent} strokeWidth="5" />
      <path d="M38 20v6m-3-3h6M23 38h5" stroke={brass} />
    </>
  ),
  angel: (
    <>
      <ellipse cx="32" cy="13" rx="10" ry="3" stroke={brass} strokeWidth="3" />
      <path d="m27 29-17-8 3 20 13 4-1 8h14l-1-8 13-4 3-20-17 8Z" fill={paper} />
      <circle cx="32" cy="26" r="6" fill={accent} />
      <path d="M32 32v19m-18-24 12 9m-10-3 10 9m24-15-12 9m10-3-10 9" stroke={brass} />
    </>
  ),
  'alert-citizen': (
    <>
      <path d="M13 31 32 14l19 17v21H13Z" fill={paper} />
      <path d="M10 31 32 11l22 20" stroke={accent} strokeWidth="3" />
      <path d="M21 35s5-7 11-7 11 7 11 7-5 7-11 7-11-7-11-7Z" fill={accent} />
      <circle cx="32" cy="35" r="3" fill={paper} />
      <path d="M27 52v-7h10v7" fill={brass} />
    </>
  ),
  syndicate: (
    <>
      <path d="M32 18 15 40h34Z" stroke={brass} strokeWidth="3" />
      <circle cx="32" cy="17" r="8" fill={ink} />
      <circle cx="15" cy="43" r="8" fill={accent} />
      <circle cx="49" cy="43" r="8" fill={accent} />
      <path d="M29 17h6M12 43h6m28 0h6M32 32v7" stroke={paper} />
      <path d="M26 54h12" stroke={brass} />
    </>
  ),
  escobar: (
    <>
      <path d="M19 25q0-13 13-13t13 13v17L32 54 19 42Z" fill={paper} />
      <path d="m19 26 8-5 10 1 8 4V17q-13-12-26 0Z" fill={ink} />
      <path d="m24 37 8-3 8 3-8 5Z" fill={ink} />
      <path d="M24 29h5m6 0h5m-14 18h12" />
      <path d="M13 22v27m-7-29q7-12 14 0M10 28l3-4 5 4" stroke={brass} />
    </>
  ),
  velasquez: (
    <>
      <path d="M17 26q15-21 30 0v16L32 54 17 42Z" fill={ink} />
      <path d="m20 24 12-8 12 8M24 32h5m6 0h5m-9 8h7" stroke={paper} />
      <path d="M38 29v16M13 49l9-8m29 8-9-8" stroke={brass} />
      <path d="m26 44 6 6 6-6" fill={accent} />
    </>
  ),
  blanco: (
    <>
      <path d="M16 48V27q0-16 16-16t16 16v21Z" fill={ink} />
      <path d="M22 23h20v17L32 50 22 40Z" fill={paper} />
      <path d="m19 26 13-13 13 13" fill={accent} />
      <path d="M25 30h4m6 0h4m-11 11h8" />
      <circle cx="18" cy="36" r="4" stroke={brass} />
      <circle cx="46" cy="36" r="4" stroke={brass} />
      <path d="m23 49 9 5 9-5" stroke={brass} />
    </>
  ),
  bridget: (
    <>
      <path d="M18 46V24q0-14 14-14t14 14v22" fill={ink} />
      <path d="M22 24h20v13L32 46 22 37Z" fill={paper} />
      <path d="m20 23 4-11h16l4 11Z" fill={accent} />
      <path d="M32 14v6m-3-3h6M25 30h4m6 0h4m-10 9h6" />
      <path d="M23 43v5a5 5 0 0 0 10 0v-3m-5 8v3h12v-6" stroke={brass} strokeWidth="2.5" />
      <circle cx="41" cy="47" r="4" fill={accent} />
    </>
  ),
  moreno: (
    <>
      <path d="m17 29 4-15 11 4 11-4 4 15M11 30h42" fill={ink} />
      <path d="M21 34v10l11 10 11-10V34" fill={paper} />
      <path d="M25 37h5m5 0h5m-13 8h10" />
      <path d="M23 24h18m-27 25 9-5m27 5-9-5" stroke={brass} />
      <path d="m29 47 3-4 3 4-3 6Z" fill={accent} />
    </>
  ),
  martinez: (
    <>
      <path d="m16 22 16-11 16 11-4 8H20Z" fill={ink} />
      <path d="M22 32v10l10 11 10-11V32" fill={paper} />
      <path d="m29 18 3-2 3 2v5l-3 3-3-3Z" fill={brass} />
      <path d="M25 36h4m6 0h4m-11 9h8" />
      <path d="m14 43 7-1 3 8-8 3Z" fill={accent} />
      <path d="m17 45 3 3" stroke={paper} />
    </>
  ),
  bonaparte: (
    <>
      <path d="m10 26 8-15 14 10 14-10 8 15-22 7Z" fill={ink} />
      <path d="M22 34v10l10 9 10-9V34" fill={paper} />
      <path d="m27 18 5 4 5-4" stroke={brass} />
      <path d="M25 37h4m6 0h4m-12 9h10" />
      <path d="M14 43h7v10h-7m29-10h7v10h-7" fill={accent} />
      <path d="M15 46h6m22 0h6" stroke={brass} />
    </>
  ),
  chaplin: (
    <>
      <path d="M19 25v-6q13-17 26 0v6M13 27h38" fill={ink} />
      <path d="M22 30v13l10 11 10-11V30" fill={paper} />
      <path d="M25 34h4m6 0h4" />
      <path d="M28 41h8v5h-8Z" fill={ink} />
      <path d="M14 53V40q0-7 6-4" stroke={brass} strokeWidth="3" />
      <path d="m24 48 8 4 8-4" stroke={accent} />
    </>
  ),
  churchill: (
    <>
      <path d="m17 27 5-15h21l4 15M10 29h44" fill={ink} />
      <path d="M20 33v10l12 10 12-10V33" fill={paper} />
      <path d="m25 36 5-1m5 0 5 1m-13 10h10" />
      <path d="m37 42 16 1-1 4-16-2Z" fill={brass} />
      <path d="m25 52 7-5 7 5-7 2Z" fill={accent} />
    </>
  ),
  yakuza: (
    <>
      <path d="m14 14 38 37M49 11 12 52" stroke={ink} strokeWidth="4" />
      <path d="m40 15 9 9M15 40l9 9" stroke={brass} strokeWidth="4" />
      <circle cx="32" cy="32" r="10" fill={paper} />
      <path d="M32 22c-15 8 15 12 0 20-15-8 15-12 0-20Z" fill={accent} />
      <path d="M28 31h1m7 2h1" stroke={brass} />
    </>
  ),
  masked: (
    <>
      <path d="m16 15 16 7 16-7-2 29-14 11-14-11Z" fill={ink} />
      <path d="m32 22 16-7-2 29-14 11Z" fill={paper} />
      <path d="m21 28 7 4m15-4-7 4M26 44l6-3 6 3" stroke={accent} strokeWidth="3" />
      <path d="M32 23v15" stroke={brass} />
    </>
  ),
  jupiter: (
    <>
      <circle cx="32" cy="32" r="17" fill={paper} />
      <path d="M18 24q14 8 28 0M16 33q16 8 32 0M20 42q11 5 23 0" stroke={accent} strokeWidth="3" />
      <ellipse cx="32" cy="33" rx="27" ry="9" transform="rotate(-25 32 33)" stroke={brass} />
      <ellipse cx="39" cy="36" rx="5" ry="3" fill={brass} />
    </>
  ),
  ronant: (
    <>
      <path d="m12 27 20-17 20 17-20 8Z" fill={brass} />
      <path d="M19 33v11l13 11 13-11V33" fill={ink} />
      <path d="m23 36 6 2m12-2-6 2m-7 9h8" stroke={paper} />
      <path d="m32 14 0 18m-7-12-3 9m17-9 3 9M13 48l10 4m28-4-10 4" stroke={accent} />
    </>
  ),
  devil: (
    <>
      <path d="m18 25-5-14 15 12h8l15-12-5 14 1 16-15 14-15-14Z" fill={accent} />
      <path d="m23 31 6 3m12-3-6 3m-10 9 7-3 7 3" stroke={paper} strokeWidth="3" />
      <path d="m28 48 4 7 4-7" fill={ink} />
      <path d="m9 34 7 6m39-6-7 6" stroke={brass} />
    </>
  ),
  fiend: (
    <>
      <path d="m15 20 9 5 8-13 8 13 9-5-4 25-13 10-13-10Z" fill={ink} />
      <path d="m20 32 9 5m15-5-9 5" stroke={accent} strokeWidth="4" />
      <path d="m24 44 8 5 8-5m-13 2 2-4m8 4-2-4" stroke={paper} />
      <path d="m32 20 0 9m-18-16-3 5m39-5 3 5" stroke={brass} />
    </>
  ),
  liaison: (
    <>
      <path d="M31 12h22v17H42l-7 6v-6h-4Z" fill={accent} />
      <circle cx="38" cy="20" r="2" fill={paper} stroke="none" />
      <circle cx="46" cy="20" r="2" fill={paper} stroke="none" />
      <path d="M40 20h4" stroke={paper} />
      <path d="m31 40 12 12" stroke={ink} strokeWidth="6" />
      <circle cx="23" cy="31" r="13" fill={paper} strokeWidth="2.5" />
      <path d="M17 31s3-4 6-4 6 4 6 4-3 4-6 4-6-4-6-4Z" stroke={accent} />
      <circle cx="23" cy="31" r="1.5" fill={accent} stroke="none" />
    </>
  ),
  hercules: (
    <>
      <path d="M21 16q11-10 22 0l6 12-6 15-11 11-11-11-6-15Z" fill={brass} />
      <path d="M24 25h16v17l-8 7-8-7Z" fill={paper} />
      <path d="m18 25 7 4m21-4-7 4M27 34h2m6 0h2m-9 8h8" />
      <path d="m9 42 5-3 13 14-4 4Z" fill={accent} />
      <path d="M32 13v8" stroke={accent} />
    </>
  ),
  zeus: (
    <>
      <path d="M20 27q-6-12 3-14 2-9 9-5 7-4 9 5 9 2 3 14" fill={paper} />
      <path d="M22 25h20v17L32 54 22 42Z" fill={paper} />
      <path d="m24 37 8 5 8-5-4 13h-8Z" fill={ink} />
      <path d="M26 29h3m6 0h3" stroke={accent} />
      <path d="m14 16-5 16h9l-5 19 14-25h-9l5-10Z" fill={brass} stroke={brass} />
    </>
  ),
  doppelganger: (
    <>
      <path d="M12 24a12 12 0 0 1 24 0v17L24 53 12 41Z" fill={ink} />
      <path d="M29 24a12 12 0 0 1 24 0v17L41 53 29 41Z" fill={paper} />
      <path d="M17 28h5m5 0h4m-13 13h11" stroke={paper} />
      <path d="M34 28h5m5 0h4m-14 13h12" stroke={accent} />
      <path d="M32 10v43" stroke={brass} strokeDasharray="2 4" />
      <path d="m36 16 2-2m7 1 2 2" stroke={brass} />
    </>
  ),
  minion: (
    <>
      <path d="M18 27 25 14h14l7 13-3 17-11 11-11-11Z" fill={ink} />
      <path d="M23 28h18l-9 14Z" fill={paper} />
      <path d="m25 31 4 2m10-2-4 2" stroke={accent} />
      <path d="m21 13-6 6m28-6 6 6M27 48h10" stroke={brass} />
      <path d="m16 49 6-5m26 5-6-5" stroke={accent} />
    </>
  ),
  mason: (
    <>
      <path d="m14 22 18 31 18-31" stroke={ink} strokeWidth="5" />
      <path d="m18 48 14-35 14 35" stroke={accent} strokeWidth="3" />
      <path d="M21 37h22M27 19h10" stroke={brass} />
      <circle cx="32" cy="12" r="4" fill={brass} />
      <path d="m11 17 6 4m30 0 6-4" stroke={brass} />
    </>
  ),
  troublemaker: (
    <>
      <path d="M12 22h15v23H12Zm25-2h15v23H37Z" fill={paper} />
      <path d="m19 28 4 5-4 5-4-5Zm25-2 4 5-4 5-4-5Z" fill={accent} stroke={accent} />
      <path d="M16 15h29l-5-5m5 5-5 5M48 51H19l5-5m-5 5 5 5" stroke={brass} strokeWidth="3" />
    </>
  ),
  drunk: (
    <>
      <path d="m15 16 23-3 3 20-9 7 2 11m-7 1 14-2" fill={paper} />
      <path d="m17 25 23-3 1 11-9 7-13-5Z" fill={accent} />
      <path d="m45 22 6 5-5 5 5 5m-2-22 2-6" stroke={brass} />
      <path d="M13 48l7 3" stroke={brass} />
    </>
  ),
  insomniac: (
    <>
      <path d="M18 43v10h28V43" fill={paper} />
      <path d="M11 33s9-12 21-12 21 12 21 12-9 12-21 12-21-12-21-12Z" fill={paper} strokeWidth="2.5" />
      <circle cx="32" cy="33" r="8" fill={accent} />
      <circle cx="32" cy="33" r="3" fill={ink} stroke="none" />
      <path d="M23 8c-10 0-13 13-3 17-3-5-3-12 3-17Z" fill={brass} stroke={brass} />
      <path d="M42 11v6m-3-3h6M24 49h16" stroke={accent} />
    </>
  ),
  tanner: (
    <>
      <path d="m19 12 13 5 13-5 6 10-7 6 3 19-15 7-15-7 3-19-7-6Z" fill={accent} />
      <path d="m24 20 8 3 8-3m-8 3v24m-11-7 11 5 11-5" stroke={brass} />
      <path d="m21 15 4 2m14 0 4-2M18 46l5 2m18 0 5-2" stroke={paper} />
    </>
  ),
  hunter: (
    <>
      <path d="m13 17 32 32" stroke={ink} strokeWidth="5" />
      <path d="m22 48 29-30" stroke={brass} strokeWidth="4" />
      <path d="m10 13 5-3 10 14-6 6Z" fill={accent} />
      <path d="m43 44 8 5-3 6-9-7Z" fill={accent} />
      <path d="M14 44l9 8m22-37 7 7" stroke={ink} />
      <path d="m32 12 3 4 5-1-1 5-7 5-7-5-1-5 5 1Z" fill={paper} />
    </>
  ),
};
