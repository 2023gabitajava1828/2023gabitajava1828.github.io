import { describe, expect, it } from 'vitest';
import { localDataLocation } from '../../src/app/storageLocation';

describe('existing data namespaces', () => {
  it('keeps the original root database name across hash routes, queries and the visible brand', () => {
    for (const href of [
      'https://mafia-play.github.io/',
      'https://mafia-play.github.io/index.html?lang=en#/game/synthetic',
      'https://mafia-play.github.io/#/new?favorite=synthetic',
    ]) {
      expect(localDataLocation(href)).toEqual({
        origin: 'https://mafia-play.github.io',
        basePath: '/',
        databaseName: 'mafia-platform:/',
        configuredVersion: 2,
      });
    }
  });

  it('retains the exact subdirectory namespace instead of silently merging it with the root', () => {
    expect(localDataLocation('https://example.test/mafia/index.html#/settings')).toEqual({
      origin: 'https://example.test',
      basePath: '/mafia/',
      databaseName: 'mafia-platform:/mafia/',
      configuredVersion: 2,
    });
    expect(localDataLocation('https://example.test/mafia/').databaseName).not.toBe(
      localDataLocation('https://example.test/').databaseName,
    );
    expect(localDataLocation('https://example.test/a%20b/#/').databaseName).toBe('mafia-platform:/a%20b/');
  });

  it('distinguishes browser origins and ports while excluding private query and hash text from diagnostics', () => {
    const local = localDataLocation('http://localhost:5173/mafia/?private=omit#/game/omit');
    const other = localDataLocation('http://localhost:5174/mafia/');
    expect(local.origin).toBe('http://localhost:5173');
    expect(other.origin).toBe('http://localhost:5174');
    expect(local.databaseName).toBe(other.databaseName);
    expect(JSON.stringify(local)).not.toContain('omit');
  });
});
