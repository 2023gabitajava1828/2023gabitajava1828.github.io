import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import dossier from '../../research/dossiers/dadestan-club-lahijan.json';
import releaseCatalog from '../../research/release-catalog.json';
import { research, matchesSearch } from '../../src/features/catalog/research';
import { projectScenarios } from '../../src/features/catalog/builtins';
import { ResearchDossierPanel, hasResearchDossier } from '../../src/features/catalog/DossierPanel';
import { PreferencesProvider } from '../../src/ui/preferences';
import { parseScenarioPackage } from '../../src/features/catalog/packages';

const scenarioId = 'fa_dadestan_club_lahijan';
afterEach(() => vi.unstubAllGlobals());

describe('Dadestan transcription registration and evidence boundaries', () => {
  it('keeps the supplied nine role types searchable under their own ten-player scenario', () => {
    const scenario = research.scenarios.find((record) => record.id === scenarioId)!;
    expect(scenario).toBeDefined();
    expect(matchesSearch('دادستان', scenario.name)).toBe(true);
    expect(matchesSearch('Prosecutor', scenario.name)).toBe(true);
    const roles = research.roles.filter((role) => role.scenarioId === scenarioId);
    expect(roles.map((role) => role.english.toUpperCase()).sort()).toEqual([
      'DESTROYER',
      'DETECTIVE',
      'DOCTOR',
      'GUARDIAN',
      'MAFIA BOSS',
      'PROSECUTOR',
      'SIMPLE CITIZEN',
      'SNIPER',
      'TRICKSTER',
    ]);
    expect(new Set(roles.map((role) => role.id)).size).toBe(9);
    expect(roles.filter((role) => role.team === 'مافیا')).toHaveLength(3);
    expect(dossier.inventory).toMatchObject({
      playerCount: 10,
      mafiaCount: 3,
      citizenCount: 7,
      distinctRoleTypes: 9,
    });
    expect(dossier.inventory.roster.reduce((sum, role) => sum + role.count, 0)).toBe(10);
    const citizen = roles.find((role) => role.english.toUpperCase() === 'SIMPLE CITIZEN')!;
    expect(dossier.inventory.roster.find((role) => role.roleId === citizen.id)?.count).toBe(2);
    expect(research.scenarios.find((record) => record.id === 'unknown_panahban')).toBeUndefined();
    expect(research.scenarioAliases.unknown_panahban.replacementId).toBe(scenarioId);
    expect(hasResearchDossier('unknown_panahban')).toBe(false);
  });

  it('keeps source uncertainty visible and never registers the dossier as an executable ruleset', () => {
    const source = research.sources.find((record) => record.id === 'CLD-S01')!;
    expect(source.url).toBe('');
    expect(dossier.editionDate).toBeNull();
    expect(dossier.sources.find((record) => record.sourceId === 'CLD-S01')).toMatchObject({
      verified: false,
      publicationDate: null,
      url: '',
    });
    expect(dossier.accessAudit.originalImagesViewed).toBe(false);
    const rules = dossier.rules;
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.evidence.length).toBeGreaterThan(0);
      for (const evidence of rule.evidence) {
        expect(evidence.sourceId).toBe('CLD-S01');
        expect(evidence.locator).toMatch(/تصویر/);
      }
    }
    expect(projectScenarios.some((scenario) => scenario.id === scenarioId)).toBe(false);
    expect(
      releaseCatalog.candidates.some((candidate) => candidate.baselineResearchIds.includes(scenarioId)),
    ).toBe(false);
    expect(() => parseScenarioPackage(JSON.stringify(dossier))).toThrow();
    expect(
      research.roles
        .filter((role) => role.scenarioId === scenarioId)
        .every((role) => role.support === 'research'),
    ).toBe(true);
  });

  it.each(['fa', 'en'] as const)(
    'renders the supplied-text disclosure in %s without implying image/PDF review',
    (language) => {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ language }) });
      const html = renderToStaticMarkup(
        createElement(PreferencesProvider, {
          children: createElement(ResearchDossierPanel, { baselineId: scenarioId }),
        }),
      );
      expect(html).toContain('CLUB LAHIJAN');
      expect(html).toContain(
        language === 'fa'
          ? 'رونویسی کاربر؛ قواعد جزئی، بدون اجرای خودکار'
          : 'User transcription; partial rules, no automation',
      );
      expect(html).toContain(
        language === 'fa'
          ? 'اصل تصاویر، پیوند انتشار، تاریخ و نسخه رسمی در اختیار نیست'
          : 'The original images, publication link, date and official edition were not supplied',
      );
      expect(html).not.toContain(language === 'fa' ? 'صفحه PDF دیده‌شده' : 'PDF pages viewed');
    },
  );
});
