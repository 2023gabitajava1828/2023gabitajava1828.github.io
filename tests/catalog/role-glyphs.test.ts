import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  RoleGlyph,
  resolveGlyphTeam,
  resolveRoleGlyph,
  roleGlyphNames,
  roleArtChoices,
  roleArtIconId,
  selectedRoleArtId,
  roleVersionMark,
} from '../../src/ui/RoleGlyph';
import research from '../../src/data/research.generated.json';

describe('local role artwork', () => {
  it('resolves Persian names, English names and legacy generic icons consistently', () => {
    expect(resolveRoleGlyph('رئیس مافیا', 'mask')).toBe('boss');
    expect(resolveRoleGlyph('Mafia Boss', 'mask')).toBe('boss');
    expect(resolveRoleGlyph('پناه‌بان', 'shield')).toBe('guardian');
    expect(resolveRoleGlyph('دادستان', 'users')).toBe('prosecutor');
    expect(resolveRoleGlyph('Doctor', 'users')).toBe('doctor');
    expect(resolveRoleGlyph('کارآگاه', 'users')).toBe('detective');
    expect(resolveRoleGlyph('نقش سفارشی', 'search')).toBe('detective');
  });

  it('honors fixed custom artwork identifiers without interpreting mechanics', () => {
    for (const iconId of roleGlyphNames) expect(resolveRoleGlyph('نقش سفارشی', iconId)).toBe(iconId);
    expect(resolveRoleGlyph('پناه‌بان', 'doctor')).toBe('doctor');
    expect(resolveRoleGlyph('نقش ناشناخته')).toBe('card');
  });

  it('never turns imported identifiers into markup, asset requests or executable content', () => {
    for (const value of [
      '__proto__',
      'constructor',
      'toString',
      'https://untrusted.invalid/icon.svg',
      'javascript:alert(1)',
      '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    ]) {
      expect(resolveRoleGlyph(value, value)).toBe('card');
      const markup = renderToStaticMarkup(
        createElement(RoleGlyph, { name: value, iconId: value, team: value }),
      );
      expect(markup).toContain('data-glyph="card"');
      expect(markup).toContain('data-team="unknown"');
      expect(markup).not.toMatch(/script|onload|https?:|foreignObject|href=/i);
      expect(markup).not.toContain(value);
    }
  });

  it('keeps artwork decorative and team cues explicit without inferring affiliations', () => {
    const mafia = renderToStaticMarkup(createElement(RoleGlyph, { name: 'Doctor', team: 'mafia', size: 48 }));
    expect(mafia).toContain('aria-hidden="true"');
    expect(mafia).toContain('focusable="false"');
    expect(mafia).toContain('data-glyph="doctor"');
    expect(mafia).toContain('data-team="mafia"');
    expect(mafia).toContain('width="48"');
    expect(resolveGlyphTeam('مافیا')).toBe('mafia');
    expect(resolveGlyphTeam('شهروند')).toBe('town');
    expect(resolveGlyphTeam('independent')).toBe('independent');
    expect(resolveGlyphTeam('werewolves')).toBe('unknown');
    expect(resolveGlyphTeam()).toBe('unknown');
    expect(renderToStaticMarkup(createElement(RoleGlyph, { name: 'Mafia Boss' }))).toContain(
      'data-team="unknown"',
    );
  });

  it('gives every bundled research role its own known identity rather than a generic fallback', () => {
    expect(research.roles.length).toBeGreaterThanOrEqual(201);
    for (const role of research.roles) {
      const direct = resolveRoleGlyph(role.name);
      expect(direct, `${role.id}: ${role.name}`).not.toBe('card');
      expect(resolveRoleGlyph(`${role.name} ${role.english}`), role.id).toBe(direct);
    }
  });

  it('separates named identities that previously collided through broad matching', () => {
    expect(resolveRoleGlyph('دکتر')).toBe('doctor');
    expect(resolveRoleGlyph('دکتر واتسون')).toBe('watson');
    expect(resolveRoleGlyph('دکتر لکتر')).toBe('lecter');
    expect(resolveRoleGlyph('کارآگاه')).toBe('detective');
    expect(resolveRoleGlyph('کارآگاه رابط')).toBe('liaison');
    expect(resolveRoleGlyph('بازپرس')).toBe('interrogator');
    expect(resolveRoleGlyph('قاضی')).toBe('judge');
    expect(resolveRoleGlyph('دادستان')).toBe('prosecutor');
    expect(resolveRoleGlyph('محافظ مافیا')).toBe('mafia-guardian');
    expect(resolveRoleGlyph('پناه‌بان')).toBe('guardian');
    for (const unknown of ['not a doctor', 'doctor arbitrary custom role', 'کارآگاه تازه و ناشناخته'])
      expect(resolveRoleGlyph(unknown)).toBe('card');
  });

  it('makes every picker choice explicit while preserving legacy name-based assignments', () => {
    expect(new Set(roleArtChoices.map((choice) => choice.id))).toEqual(new Set(roleGlyphNames));
    expect(roleArtChoices).toHaveLength(roleGlyphNames.length);
    for (const choice of roleArtChoices) {
      expect(choice.name.fa.trim()).not.toBe('');
      expect(choice.name.en.trim()).not.toBe('');
      const iconId = roleArtIconId(choice.id);
      expect(selectedRoleArtId(iconId)).toBe(choice.id);
      expect(resolveRoleGlyph('Doctor', iconId)).toBe(choice.id);
    }
    expect(resolveRoleGlyph('Doctor', 'users')).toBe('doctor');
    expect(resolveRoleGlyph('Doctor', 'art:unknown')).toBe('card');
    expect(selectedRoleArtId('art:__proto__')).toBeUndefined();
    expect(selectedRoleArtId('https://untrusted.invalid/doctor.svg')).toBeUndefined();
  });

  it('adds a stable edition cue without exposing an imported revision label or changing identity', () => {
    expect(roleVersionMark('scenario-a@1:doctor')).toBe(roleVersionMark('scenario-a@1:doctor'));
    expect(roleVersionMark('scenario-a@1:doctor')).not.toBe(roleVersionMark('scenario-a@2:doctor'));
    const markup = renderToStaticMarkup(
      createElement(RoleGlyph, {
        name: 'Doctor',
        versionKey: '<img onerror=alert(1)>',
        size: 88,
      }),
    );
    expect(markup).toContain('data-glyph="doctor"');
    expect(markup).toContain('data-version-mark=');
    expect(markup).not.toMatch(/onerror|<img|alert/);
    expect(renderToStaticMarkup(createElement(RoleGlyph, { name: 'Doctor' }))).not.toContain(
      'data-version-mark=',
    );
  });
});
