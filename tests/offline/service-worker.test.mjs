import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { describe, it, expect, vi } from 'vitest';

const template = await readFile(
  new URL('../../src/offline/service-worker.template.js', import.meta.url),
  'utf8',
);
const content = '<!doctype html><title>Local test shell</title>';
const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))).toString(
  'hex',
);
const manifest = {
  buildId: 'fixture-build',
  assets: [{ url: './index.html', sha256: digest }],
  totalBytes: content.length,
};
function runtime({ scope = 'https://example.test/project/', body = content } = {}) {
  const handlers = new Map(),
    data = new Map();
  const cache = {
    put: async (key, response) => data.set(typeof key === 'string' ? key : key.url, response.clone()),
    match: async (key) => data.get(typeof key === 'string' ? key : key.url)?.clone(),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => []),
    delete: vi.fn(async () => {
      data.clear();
      return true;
    }),
  };
  const fetch = vi.fn(async () => new Response(body));
  const self = {
    registration: { scope },
    location: new URL(scope),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener: (type, handler) => handlers.set(type, handler),
  };
  vm.runInNewContext(template.replace('__BUILD_MANIFEST__', JSON.stringify(manifest)), {
    self,
    caches,
    fetch,
    Request,
    Response,
    URL,
    crypto,
    Uint8Array,
    Error,
    JSON,
  });
  const dispatch = async (type, properties = {}) => {
    const promises = [];
    let response;
    handlers.get(type)({
      ...properties,
      waitUntil: (promise) => promises.push(promise),
      respondWith: (promise) => {
        response = promise;
      },
    });
    await Promise.all(promises);
    return response ? await response : undefined;
  };
  return { dispatch, data, caches, fetch, self };
}
describe('static offline shell integrity and scope', () => {
  it('marks ready only after every essential asset matches its digest', async () => {
    const app = runtime(),
      port = { postMessage: vi.fn() };
    await app.dispatch('install');
    await app.dispatch('message', { data: { type: 'OFFLINE_STATUS' }, ports: [port] });
    expect(port.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ ready: true, missing: 0, buildId: 'fixture-build', assets: 1 }),
    );
    app.data.delete('https://example.test/project/index.html');
    await app.dispatch('message', { data: { type: 'OFFLINE_STATUS' }, ports: [port] });
    expect(port.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ ready: false, missing: 1 }));
  });
  it('deletes an incomplete shell instead of advertising offline readiness', async () => {
    const app = runtime({ body: 'truncated download' });
    await expect(app.dispatch('install')).rejects.toThrow('integrity mismatch');
    expect(app.caches.delete).toHaveBeenCalledWith('mafia-shell-/project/-fixture-build');
    expect(app.data.size).toBe(0);
  });
  it('serves the prepared entry point when the origin is unavailable', async () => {
    const app = runtime();
    await app.dispatch('install');
    app.fetch.mockRejectedValue(new Error('origin offline'));
    const result = await app.dispatch('fetch', {
      request: { url: 'https://example.test/project/', mode: 'navigate', method: 'GET' },
    });
    expect(await result.text()).toBe(content);
    const file = await app.dispatch('fetch', {
      request: { url: 'https://example.test/project/index.html', mode: 'cors', method: 'GET' },
    });
    expect(await file.text()).toBe(content);
  });
  it('does not replace other documents or intercept a foreign origin', async () => {
    const app = runtime();
    await app.dispatch('install');
    app.fetch.mockResolvedValue(new Response('other document'));
    const other = await app.dispatch('fetch', {
      request: { url: 'https://example.test/project/guide.html', mode: 'navigate', method: 'GET' },
    });
    expect(await other.text()).toBe('other document');
    expect(
      await app.dispatch('fetch', {
        request: { url: 'https://foreign.test/project/', mode: 'navigate', method: 'GET' },
      }),
    ).toBeUndefined();
    expect(
      await app.dispatch('fetch', {
        request: { url: 'https://example.test/another-project/', mode: 'navigate', method: 'GET' },
      }),
    ).toBeUndefined();
  });
  it('keeps scope-separated shell caches and does not force waiting-worker activation', async () => {
    const app = runtime({ scope: 'https://example.test/another/' });
    await app.dispatch('install');
    await app.dispatch('activate');
    expect(app.caches.open).toHaveBeenCalledWith('mafia-shell-/another/-fixture-build');
    expect(app.self.clients.claim).toHaveBeenCalledOnce();
    expect(app.caches.delete).not.toHaveBeenCalled();
    expect(template).not.toContain('skipWaiting(');
  });
  it('keeps hashed chunks of an older open document available during an update', async () => {
    const app = runtime();
    await app.dispatch('install');
    app.caches.keys.mockResolvedValue(['mafia-shell-/other/-old', 'mafia-shell-/project/-old']);
    app.caches.open.mockImplementation(async (name) =>
      name === 'mafia-shell-/project/-old'
        ? {
            match: async (request) => {
              const url = typeof request === 'string' ? request : request.url;
              if (url.endsWith('/__offline_ready__')) return new Response('ready');
              if (url.endsWith('/assets/old-hashed.js')) return new Response('old verified chunk');
            },
          }
        : {
            match: async (request) =>
              app.data.get(typeof request === 'string' ? request : request.url)?.clone(),
          },
    );
    const result = await app.dispatch('fetch', {
      request: { url: 'https://example.test/project/assets/old-hashed.js', mode: 'cors', method: 'GET' },
    });
    expect(await result.text()).toBe('old verified chunk');
    expect(app.caches.open).not.toHaveBeenCalledWith('mafia-shell-/other/-old');
  });
  it('serves a pinned static module despite a host Vary: Origin header', async () => {
    const app = runtime();
    const assetURL = 'https://example.test/project/assets/pinned.js';
    // The precache request had no Origin; the later module request has one.
    const response = new Response('verified static bytes', { headers: { Vary: 'Origin' } });
    const match = vi.fn(async (request, options) => {
      const url = typeof request === 'string' ? request : request.url;
      if (url !== assetURL) return undefined;
      const originChanged = typeof request !== 'string' && request.headers?.get('Origin');
      return originChanged && !options?.ignoreVary ? undefined : response.clone();
    });
    app.caches.open.mockResolvedValue({ match });
    app.fetch.mockRejectedValue(new Error('origin is unavailable'));
    const result = await app.dispatch('fetch', {
      request: new Request(assetURL, { headers: { Origin: 'https://example.test' } }),
    });
    expect(await result.text()).toBe('verified static bytes');
    expect(app.fetch).not.toHaveBeenCalled();
  });
});
