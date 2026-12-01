import { STORAGE_DATABASE_VERSION } from '../storage/types';

export function localDataLocation(href: string) {
  const base = new URL('.', href);
  return Object.freeze({
    origin: base.origin,
    basePath: base.pathname,
    databaseName: `mafia-platform:${base.pathname}`,
    configuredVersion: STORAGE_DATABASE_VERSION,
  });
}
