import { memo } from 'react';
import { accent, ink, paper, surface, edge, brass } from './role-art-palette';
import { normalizeRoleArtName, resolveRoleGlyph, roleArtwork } from './role-art-registry';
export {
  resolveRoleGlyph,
  roleGlyphNames,
  roleArtChoices,
  roleArtIconId,
  selectedRoleArtId,
} from './role-art-registry';
export type { RoleGlyphName } from './role-art-registry';
export type GlyphTeam = 'town' | 'mafia' | 'independent' | 'unknown';

export function resolveGlyphTeam(team?: string): GlyphTeam {
  const normalized = normalizeRoleArtName(team || '');
  if (/^(town|townsfolk|citizens?|villagers?|شهروند|شهروندان|شهر|روستایی|روستاییان)$/.test(normalized))
    return 'town';
  if (/^(mafia|mafiosi|مافیا|مافیاها)$/.test(normalized)) return 'mafia';
  if (/^(independent|neutral|مستقل)$/.test(normalized)) return 'independent';
  return 'unknown';
}

/** A visual edition cue, not a unique identifier or trust/security signature. */
export function roleVersionMark(value: string): number {
  let hash = 2166136261;
  for (const char of value.slice(0, 512)) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  return (hash >>> 0) & 0xffff;
}
function VersionSeal({ mark }: { mark: number }) {
  return (
    <g stroke={brass} strokeWidth="1" opacity="0.85">
      {[0, 1, 2, 3].map((index) => {
        const nibble = (mark >>> (index * 4)) & 15;
        const x = 23 + index * 6;
        return (
          <g key={index} transform={`translate(${x} 58)`}>
            <circle r="1" fill={brass} stroke="none" />
            {(nibble & 1) !== 0 && <path d="M0-2v1" />}
            {(nibble & 2) !== 0 && <path d="M1 0h1" />}
            {(nibble & 4) !== 0 && <path d="M0 1v1" />}
            {(nibble & 8) !== 0 && <path d="M-2 0h1" />}
          </g>
        );
      })}
    </g>
  );
}

function TeamSeal({ team }: { team: GlyphTeam }) {
  if (team === 'unknown') return null;
  return (
    <g transform="translate(49 49)" stroke={ink} strokeWidth="1.5">
      <rect x="-1" y="-1" width="13" height="13" rx="4" fill={paper} stroke={edge} />
      {team === 'town' ? (
        <path d="m5.5 1 3.5 1.5V6c0 2-3.5 4-3.5 4S2 8 2 6V2.5Z" fill={accent} />
      ) : team === 'mafia' ? (
        <path d="m5.5 1 4.5 4.5-4.5 4.5L1 5.5Z" fill={accent} />
      ) : (
        <path d="m5.5 1 1.3 3.2L10 5.5 6.8 6.8 5.5 10 4.2 6.8 1 5.5l3.2-1.3Z" fill={accent} />
      )}
    </g>
  );
}

export interface RoleGlyphProps {
  name: string;
  iconId?: string;
  team?: string;
  size?: number;
  className?: string;
  /** Stable local revision label; the adjacent scenario/version text is authoritative. */
  versionKey?: string;
}

/** Use beside a textual role label in an already-authorized role view.
 * Never render a role-specific glyph behind a concealed card or public seat. */
export const RoleGlyph = memo(function RoleGlyph({
  name,
  iconId,
  team,
  size = 64,
  className = '',
  versionKey,
}: RoleGlyphProps) {
  const kind = resolveRoleGlyph(name, iconId);
  const affiliation = resolveGlyphTeam(team);
  const versionMark = versionKey ? roleVersionMark(versionKey) : undefined;
  const dimension = Number.isFinite(size) ? Math.min(512, Math.max(16, size)) : 64;
  return (
    <svg
      width={dimension}
      height={dimension}
      viewBox="0 0 64 64"
      fill="none"
      stroke={ink}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`role-glyph ${className}`.trim()}
      data-glyph={kind}
      data-team={affiliation}
      data-version-mark={versionMark?.toString(36)}
    >
      <path d="M14 3h36l11 11v36L50 61H14L3 50V14Z" fill={surface} stroke={edge} strokeWidth="1" />
      <path d="M8 19v-3l8-8h3m26 0h3l8 8v3M8 45v3l8 8h3" stroke={accent} strokeWidth="1.4" />
      {versionMark !== undefined && dimension >= 64 && <VersionSeal mark={versionMark} />}
      <g>{roleArtwork[kind]}</g>
      <TeamSeal team={affiliation} />
    </svg>
  );
});
