import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({ app: {} as Record<string, any>, download: vi.fn() }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({ useApp: () => bridge.app }));
vi.mock('../../src/app/utilities', () => ({
  downloadBlob: (...args: unknown[]) => bridge.download(...args),
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ t: (_fa: string, en: string) => en, n: String }),
}));
import { BackupPanel } from '../../src/features/BackupPanel';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}
const mounted: HookHarness<ReactNode>[] = [];
function mount() {
  const runner = new HookHarness<ReactNode>(() => BackupPanel());
  mounted.push(runner);
  runner.render();
  return runner;
}
function check(runner: HookHarness<ReactNode>, label: string, checked: boolean) {
  const element = elements(runner.value).find(
    (element) => element.type === 'label' && (element.props.children as ReactNode[]).includes(label),
  )!;
  elements(element)
    .find((child) => child.type === 'input')!
    .props.onChange({ target: { checked } });
  runner.render();
}
function download(runner: HookHarness<ReactNode>) {
  elements(runner.value)
    .find((element) => element.props.children === 'Download backup')!
    .props.onClick();
}
beforeEach(() => {
  bridge.download.mockReset();
  bridge.app = {
    session: { workspaceId: 'A' },
    workspaces: [
      { id: 'A', protection: 'plain' },
      { id: 'B', protection: 'plain' },
    ],
    store: {
      exportBackup: vi.fn(async () => new Blob(['synthetic backup'])),
      unlockWorkspace: vi.fn(async () => ({ workspaceId: 'B' })),
      discardSession: vi.fn(),
      lock: vi.fn(),
      releaseImport: vi.fn(),
    },
    clearNotice: vi.fn(),
    report: vi.fn(),
  };
});
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('backup operations in the interface', () => {
  it('clears an earlier failed file check before retrying with a valid passphrase', async () => {
    const staged = { summary: { version: 2, workspaceCount: 1, labels: ['Synthetic collection'] } };
    bridge.app.store.stageImport = vi
      .fn()
      .mockRejectedValueOnce({ code: 'INVALID_PASSPHRASE_OR_CORRUPT' })
      .mockResolvedValueOnce(staged);
    const runner = mount();
    const fileInput = elements(runner.value).find((element) => element.props.type === 'file')!;
    fileInput.props.onChange({ target: { files: [new Blob(['synthetic file'])] } });
    runner.render();
    const checkFile = () =>
      elements(runner.value)
        .find((element) => element.props.children === 'Check file')!
        .props.onClick();
    checkFile();
    await runner.settle();
    expect(bridge.app.report).toHaveBeenCalledExactlyOnceWith({ code: 'INVALID_PASSPHRASE_OR_CORRUPT' });
    bridge.app.clearNotice.mockClear();
    checkFile();
    expect(bridge.app.clearNotice).toHaveBeenCalledOnce();
    await runner.settle();
    expect(elements(runner.value).some((element) => element.props.children === 'File check passed')).toBe(
      true,
    );
    expect(bridge.app.report).toHaveBeenCalledOnce();
  });

  it('passes explicit compression and a cancellation signal without changing legacy defaults', async () => {
    const runner = mount();
    check(runner, 'Encrypt the file', false);
    check(runner, 'Compress the file (version 2)', true);
    download(runner);
    await runner.settle();
    expect(bridge.app.store.exportBackup).toHaveBeenCalledExactlyOnceWith(
      { kind: 'workspaces', sessions: [bridge.app.session] },
      { compression: 'gzip', signal: expect.any(AbortSignal) },
    );
    expect(bridge.download).toHaveBeenCalledOnce();
  });

  it('aborts on leaving the page and never downloads a late result', async () => {
    let resolve!: (blob: Blob) => void;
    bridge.app.store.exportBackup = vi.fn(
      () =>
        new Promise<Blob>((yes) => {
          resolve = yes;
        }),
    );
    const runner = mount();
    check(runner, 'Encrypt the file', false);
    download(runner);
    await runner.settle();
    const signal = bridge.app.store.exportBackup.mock.calls[0][1].signal as AbortSignal;
    runner.unmount();
    expect(signal.aborted).toBe(true);
    resolve(new Blob(['late synthetic result']));
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    expect(bridge.download).not.toHaveBeenCalled();
    expect(bridge.app.report).not.toHaveBeenCalled();
  });

  it('discards temporary export sessions without locking other workspace tabs', async () => {
    const runner = mount();
    check(runner, 'Encrypt the file', false);
    const include = elements(runner.value).find((element) => element.props.label === 'Include')!;
    (include.props.children as ReactElement<Props>).props.onChange({ target: { value: 'all' } });
    runner.render();
    download(runner);
    await runner.settle();
    expect(bridge.app.store.discardSession).toHaveBeenCalledExactlyOnceWith({ workspaceId: 'B' });
    expect(bridge.app.store.lock).not.toHaveBeenCalled();
    expect(bridge.download).toHaveBeenCalledOnce();
  });
});
