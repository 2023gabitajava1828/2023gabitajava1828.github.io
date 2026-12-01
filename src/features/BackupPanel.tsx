import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { downloadBlob } from '../app/utilities';
import type { BackupSelection, StagedImport, WorkspaceSession } from '../storage/types';
import { Badge, Button, Field } from '../ui/components';
import { Icon } from '../ui/Icons';
import { usePrefs } from '../ui/preferences';

export function BackupPanel() {
  const app = useApp();
  const { t, n } = usePrefs();
  const [scope, setScope] = useState('workspace'),
    [encrypted, setEncrypted] = useState(true),
    [compressed, setCompressed] = useState(false),
    [exportPass, setExportPass] = useState(''),
    [workspacePasses, setWorkspacePasses] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null),
    [importPass, setImportPass] = useState(''),
    [stage, setStage] = useState<StagedImport | null>(null),
    [protectRestore, setProtectRestore] = useState(true),
    [restorePass, setRestorePass] = useState(''),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<{ fa: string; en: string; tone: 'good' | 'warn' } | null>(null);
  const success = (fa: string, en: string) => setResult({ fa, en, tone: 'good' });
  const cancelled = () => setResult({ fa: 'عملیات لغو شد.', en: 'Operation cancelled.', tone: 'warn' });
  const stageRef = useRef<StagedImport | null>(null);
  const operationRef = useRef<AbortController | null>(null),
    mounted = useRef(true);
  stageRef.current = stage;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operationRef.current?.abort();
      if (stageRef.current) app.store?.releaseImport(stageRef.current);
    };
  }, [app.store]);
  const begin = () => {
    if (operationRef.current) return null;
    const controller = new AbortController();
    operationRef.current = controller;
    setBusy(true);
    setResult(null);
    app.clearNotice();
    return controller;
  };
  const current = (controller: AbortController) =>
    mounted.current && operationRef.current === controller && !controller.signal.aborted;
  const finish = (controller: AbortController) => {
    if (operationRef.current === controller) operationRef.current = null;
    if (mounted.current) setBusy(false);
  };
  const failed = (controller: AbortController, error: unknown) => {
    if (!mounted.current) return;
    if (controller.signal.aborted) cancelled();
    else app.report(error);
  };
  const exportData = async () => {
    if (!app.store || !app.session) return;
    const store = app.store,
      controller = begin();
    if (!controller) return;
    const temporary: WorkspaceSession[] = [];
    try {
      let selection: BackupSelection = { kind: 'workspaces', sessions: [app.session] };
      if (scope === 'all') {
        for (const workspace of app.workspaces.filter((w) => w.id !== app.session!.workspaceId)) {
          temporary.push(await store.unlockWorkspace(workspace.id, workspacePasses[workspace.id]));
          if (!current(controller)) return;
        }
        selection = { kind: 'workspaces', sessions: [app.session, ...temporary] };
      } else if (scope === 'presets')
        selection = { kind: 'collections', session: app.session, collections: ['presets'] };
      else if (scope === 'scenarios')
        selection = { kind: 'collections', session: app.session, collections: ['scenarios'] };
      else if (scope === 'groups')
        selection = { kind: 'collections', session: app.session, collections: ['groups'] };
      const blob = await store.exportBackup(selection, {
        ...(encrypted ? { passphrase: exportPass } : {}),
        ...(compressed ? { compression: 'gzip' as const } : {}),
        signal: controller.signal,
      });
      if (!current(controller)) return;
      downloadBlob(
        blob,
        `mafia-backup-${scope}-${new Date().toISOString().slice(0, 10)}${encrypted ? '.encrypted' : ''}.json`,
      );
      setExportPass('');
      setWorkspacePasses({});
      success(
        'فایل پشتیبان آماده و به مرورگر تحویل داده شد. محل ذخیره آن را بررسی کن.',
        'The backup file was handed to your browser. Check where the download was saved.',
      );
    } catch (error) {
      failed(controller, error);
    } finally {
      for (const session of temporary) store.discardSession(session);
      finish(controller);
    }
  };
  const clearStage = () => {
    if (stage) {
      app.store?.releaseImport(stage);
      setStage(null);
    }
  };
  const stageFile = async () => {
    if (!app.store || !file) return;
    const store = app.store,
      controller = begin();
    if (!controller) return;
    clearStage();
    try {
      if (file.size > 64 * 1024 * 1024) throw { code: 'FILE_TOO_LARGE' };
      const staged = await store.stageImport(file, {
        ...(importPass ? { passphrase: importPass } : {}),
        signal: controller.signal,
      });
      if (!current(controller)) {
        store.releaseImport(staged);
        return;
      }
      setStage(staged);
      setImportPass('');
    } catch (error) {
      failed(controller, error);
    } finally {
      finish(controller);
    }
  };
  const restore = async () => {
    if (!app.store || !stage) return;
    const store = app.store,
      controller = begin();
    if (!controller) return;
    try {
      const restored = await store.restoreImport(stage, {
        protection: protectRestore ? { mode: 'encrypted', passphrase: restorePass } : { mode: 'plain' },
        labelSuffix: t(' (بازیابی)', ' (restored)'),
        signal: controller.signal,
      });
      if (!current(controller)) return;
      setStage(null);
      setFile(null);
      setRestorePass('');
      await app.refreshWorkspaces();
      success(
        `${restored.length} فضای جدید بازیابی شد. از بخش فضاهای محلی می‌توانی آنها را باز کنی.`,
        `${restored.length} new workspaces were restored. Open them from the workspace section.`,
      );
    } catch (error) {
      failed(controller, error);
    } finally {
      finish(controller);
    }
  };
  return (
    <div className="backup-grid">
      <section className="panel">
        <div className="section-heading">
          <Icon name="download" />
          <h2>{t('گرفتن پشتیبان', 'Create a backup')}</h2>
        </div>
        <p>
          {t(
            'پشتیبان کامل شامل نقش‌ها، تاریخچه، گروه‌ها، سناریوها و پیش‌نویس‌های این فضاست. فایل بدون رمزگذاری قابل خواندن است.',
            'A full backup includes roles, history, groups, scenarios and drafts in this workspace. An unencrypted file is readable.',
          )}
        </p>
        <Field label={t('اطلاعات موردنظر', 'Include')}>
          <select value={scope} disabled={busy} onChange={(e) => setScope(e.target.value)}>
            <option value="workspace">
              {t('تمام اطلاعات فضای فعلی', 'Everything in the current workspace')}
            </option>
            <option value="all">{t('تمام فضاهای این مرورگر', 'All workspaces in this browser')}</option>
            <option value="presets">{t('ترکیب‌های محبوب', 'Favorite compositions')}</option>
            <option value="scenarios">{t('سناریوهای شخصی', 'Personal scenarios')}</option>
            <option value="groups">{t('گروه‌های بازیکنان', 'Player groups')}</option>
          </select>
        </Field>
        {scope === 'all' && (
          <div className="stack-tight">
            {app.workspaces
              .filter((w) => w.id !== app.session?.workspaceId && w.protection === 'encrypted')
              .map((workspace) => (
                <Field key={workspace.id} label={`${t('رمز فضای', 'Passphrase for')} ${workspace.label}`}>
                  <input
                    type="password"
                    autoComplete="current-password"
                    disabled={busy}
                    value={workspacePasses[workspace.id] || ''}
                    onChange={(e) =>
                      setWorkspacePasses((current) => ({ ...current, [workspace.id]: e.target.value }))
                    }
                  />
                </Field>
              ))}
            <p className="help-text">
              {t(
                'عبارت‌های عبور فقط برای خواندن پشتیبان همین بار استفاده می‌شوند. نشست‌های موقت پس از پایان کنار گذاشته می‌شوند.',
                'Passphrases are used for this backup read. Temporary sessions are discarded when the operation ends.',
              )}
            </p>
          </div>
        )}
        <label className="check-field">
          <input
            type="checkbox"
            disabled={busy}
            checked={encrypted}
            onChange={(e) => setEncrypted(e.target.checked)}
          />
          {t('رمزگذاری فایل', 'Encrypt the file')}
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            disabled={busy}
            checked={compressed}
            onChange={(e) => setCompressed(e.target.checked)}
          />
          {t('فشرده‌سازی فایل (نسخه ۲)', 'Compress the file (version 2)')}
        </label>
        <p className="help-text">
          {t(
            'برای تاریخچه بزرگ، فشرده‌سازی را فعال کن. سقف اندازه و اعتبارسنجی حفظ می‌شود. فایل نسخه ۲ به نسخه‌ای از برنامه نیاز دارد که این قالب را می‌خواند؛ بدون این گزینه، قالب نسخه ۱ حفظ می‌شود.',
            'Enable compression for a large history. Size and validation bounds still apply. A version 2 file needs a build that reads this format; leaving this off keeps version 1.',
          )}
        </p>
        {encrypted && (
          <Field label={t('عبارت عبور فایل: حداقل ۱۲ نویسه', 'File passphrase: at least 12 characters')}>
            <input
              type="password"
              autoComplete="new-password"
              disabled={busy}
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
            />
          </Field>
        )}
        <Button
          icon="download"
          disabled={busy || (encrypted && [...exportPass].length < 12)}
          onClick={() => void exportData()}
        >
          {busy ? t('در حال پردازش…', 'Processing…') : t('دانلود پشتیبان', 'Download backup')}
        </Button>
        <p className="help-text">
          {t(
            'رمز فایل را جدا نگه دار. رمز فراموش‌شده قابل بازیابی نیست. بعد از ذخیره، یک بار فایل را در دستگاه دیگر آزمایش کن.',
            'Keep the file passphrase separately. A forgotten passphrase cannot be recovered. Test your saved backup on another device.',
          )}
        </p>
      </section>
      <section className="panel">
        <div className="section-heading">
          <Icon name="upload" />
          <h2>{t('بازیابی پشتیبان', 'Restore a backup')}</h2>
        </div>
        <p>
          {t(
            'فایل ابتدا بررسی می‌شود. بازیابی در فضای تازه انجام می‌شود و اطلاعات قبلی را بازنویسی نمی‌کند.',
            'The file is validated first. Restore creates new workspaces without overwriting existing data.',
          )}
        </p>
        <Field label={t('انتخاب فایل پشتیبان', 'Choose a backup file')}>
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(e) => {
              clearStage();
              setFile(e.target.files?.[0] || null);
              setResult(null);
            }}
          />
        </Field>
        <Field label={t('رمز فایل، اگر رمزگذاری شده', 'File passphrase, if encrypted')}>
          <input
            type="password"
            autoComplete="off"
            value={importPass}
            disabled={busy}
            onChange={(e) => {
              clearStage();
              setImportPass(e.target.value);
            }}
          />
        </Field>
        <Button variant="secondary" icon="shield" disabled={!file || busy} onClick={() => void stageFile()}>
          {t('بررسی فایل', 'Check file')}
        </Button>
        {stage && (
          <div className="import-preview">
            <Badge tone="good">{t('بررسی فایل موفق بود', 'File check passed')}</Badge>
            <dl>
              <div>
                <dt>{t('قالب فایل', 'File format')}</dt>
                <dd>
                  {n(stage.summary.version)}
                  {stage.summary.compression === 'gzip' ? t('، فشرده', ', compressed') : ''}
                </dd>
              </div>
              <div>
                <dt>{t('فضای محلی', 'Workspaces')}</dt>
                <dd>{n(stage.summary.workspaceCount)}</dd>
              </div>
              <div>
                <dt>{t('بازی', 'Games')}</dt>
                <dd>{n(stage.summary.gameCount)}</dd>
              </div>
              <div>
                <dt>{t('اطلاعات ذخیره‌شده', 'Saved records')}</dt>
                <dd>{n(stage.summary.documentCount)}</dd>
              </div>
              <div>
                <dt>{t('رویداد بازی', 'Game events')}</dt>
                <dd>{n(stage.summary.eventCount)}</dd>
              </div>
            </dl>
            <p>{stage.summary.labels.join(' · ')}</p>
            <p className="help-text">
              {t(
                'سالم بودن فایل، اصالت یا درست بودن قواعد سناریو را تایید نمی‌کند.',
                'File integrity does not establish the authenticity or correctness of scenario rules.',
              )}
            </p>
            <label className="check-field">
              <input
                type="checkbox"
                disabled={busy}
                checked={protectRestore}
                onChange={(e) => setProtectRestore(e.target.checked)}
              />
              {t('رمزگذاری فضای مقصد', 'Encrypt the destination workspaces')}
            </label>
            {protectRestore && (
              <Field label={t('عبارت عبور جدید: حداقل ۱۲ نویسه', 'New passphrase: at least 12 characters')}>
                <input
                  type="password"
                  autoComplete="new-password"
                  disabled={busy}
                  value={restorePass}
                  onChange={(e) => setRestorePass(e.target.value)}
                />
              </Field>
            )}
            <Button
              icon="check"
              disabled={busy || (protectRestore && [...restorePass].length < 12)}
              onClick={() => void restore()}
            >
              {t('بازیابی در فضای تازه', 'Restore into new workspaces')}
            </Button>
          </div>
        )}
      </section>
      {busy && (
        <div className="backup-result" role="status">
          <Button
            variant="secondary"
            onClick={() => {
              operationRef.current?.abort();
              cancelled();
            }}
          >
            {t('لغو عملیات', 'Cancel operation')}
          </Button>
        </div>
      )}
      {result && (
        <div className={`notice notice-${result.tone} backup-result`} role="status">
          <Icon name={result.tone === 'good' ? 'check' : 'close'} />
          {t(result.fa, result.en)}
        </div>
      )}
    </div>
  );
}
