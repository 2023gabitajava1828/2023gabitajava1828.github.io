import { useEffect, useState } from 'react';
import { useApp } from '../app/AppProvider';
import type { StorageStatus } from '../storage/types';
import { getOfflineStatus, type OfflineStatus } from '../offline/client';
import { Badge, Button, Field, Modal, PageTitle } from '../ui/components';
import { Icon } from '../ui/Icons';
import { usePrefs, type Preferences } from '../ui/preferences';
import { enableLocalAudio, playLocalTone } from '../ui/Timer';
import { BackupPanel } from './BackupPanel';
import { StorageLocationInfo } from '../ui/StorageLocationInfo';

export function SettingsPage({ initialTab = 'display' }: { initialTab?: string }) {
  const app = useApp();
  const { t, n, prefs, setPrefs } = usePrefs();
  const [tab, setTab] = useState(initialTab),
    [status, setStatus] = useState<StorageStatus | null>(null),
    [offline, setOffline] = useState<OfflineStatus>({ state: 'checking' }),
    [creating, setCreating] = useState(false),
    [switching, setSwitching] = useState(''),
    [pass, setPass] = useState(''),
    [reset, setReset] = useState(false),
    [resetText, setResetText] = useState('');
  const refreshStorage = () => {
    void app.store?.storageStatus().then(setStatus).catch(app.report);
    void getOfflineStatus().then(setOffline);
  };
  useEffect(refreshStorage, [app.store]);
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setPrefs({ [key]: value });
  const resetAll = async () => {
    if (!app.store || resetText !== 'RESET') return;
    try {
      await app.store.resetAllData();
      try {
        localStorage.removeItem('mafia-active-workspace');
      } catch {}
      await app.refreshWorkspaces();
      setReset(false);
    } catch (error) {
      app.report(error);
    }
  };
  return (
    <>
      <PageTitle
        title={t('تنظیمات', 'Settings')}
        description={t(
          'ظاهر، زبان و صدای برنامه را تنظیم کن و از اطلاعاتت پشتیبان بگیر.',
          'Choose your appearance, language and sound, and back up your data.',
        )}
      />
      <nav className="tab-bar" aria-label={t('بخش‌های تنظیمات', 'Settings sections')}>
        {[
          ['display', t('ظاهر و زبان', 'Appearance & language')],
          ['workspaces', t('فضاهای محلی', 'Workspaces')],
          ['backup', t('پشتیبان و بازیابی', 'Backup & restore')],
          ['storage', t('فضا و آفلاین', 'Storage & offline')],
        ].map(([id, label]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'display' && (
        <div className="settings-grid">
          <section className="panel">
            <h2>{t('ظاهر برنامه', 'Appearance')}</h2>
            <Field label={t('حالت نمایش', 'Color mode')}>
              <select
                value={prefs.theme}
                onChange={(e) => set('theme', e.target.value as Preferences['theme'])}
              >
                <option value="system">{t('هماهنگ با سیستم', 'Follow system')}</option>
                <option value="light">{t('روشن', 'Light')}</option>
                <option value="dark">{t('تاریک', 'Dark')}</option>
                <option value="amoled">{t('سیاه کامل', 'True black')}</option>
                <option value="contrast-light">{t('کنتراست بالا روشن', 'High contrast light')}</option>
                <option value="contrast-dark">{t('کنتراست بالا تاریک', 'High contrast dark')}</option>
              </select>
            </Field>
            <Field label={t('سبک ظاهر', 'Visual style')}>
              <select
                value={prefs.style}
                onChange={(e) => set('style', e.target.value as Preferences['style'])}
              >
                <option value="classic">{t('کلاسیک مافیا', 'Classic Mafia')}</option>
                <option value="minimal">{t('مینیمال', 'Minimal')}</option>
                <option value="noir">{t('کارآگاهی', 'Noir')}</option>
                <option value="cinematic">{t('سینمایی', 'Cinematic')}</option>
              </select>
            </Field>
            <Field label={t('رنگ اصلی', 'Accent color')}>
              <select
                value={prefs.accent}
                onChange={(e) => set('accent', e.target.value as Preferences['accent'])}
              >
                <option value="garnet">{t('زرشکی', 'Garnet')}</option>
                <option value="violet">{t('بنفش', 'Violet')}</option>
                <option value="teal">{t('سبزآبی', 'Teal')}</option>
                <option value="amber">{t('کهربایی', 'Amber')}</option>
              </select>
            </Field>
            <Field label={t('اندازه متن', 'Text size')}>
              <select value={prefs.fontScale} onChange={(e) => set('fontScale', Number(e.target.value))}>
                <option value="1">{t('استاندارد', 'Standard')}</option>
                <option value="1.15">{t('بزرگ', 'Large')} · 115%</option>
                <option value="1.3">{t('بزرگ‌تر', 'Extra large')} · 130%</option>
              </select>
            </Field>
            <label className="check-field">
              <input type="checkbox" checked={prefs.dense} onChange={(e) => set('dense', e.target.checked)} />
              {t('نمای فشرده', 'Compact layout')}
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={prefs.reduceMotion}
                onChange={(e) => set('reduceMotion', e.target.checked)}
              />
              {t('کاهش حرکت و جلوه‌ها', 'Reduce motion & effects')}
            </label>
            <p className="help-text">
              {t(
                'تیم و وضعیت با متن و نشان هم مشخص می‌شود؛ رنگ تنها نشانه نیست. تنظیم کاهش حرکت سیستم نیز رعایت می‌شود.',
                'Teams and statuses use text and symbols as well as color. The system’s reduced-motion setting is also respected.',
              )}
            </p>
          </section>
          <div className="stack">
            <section className="panel">
              <h2>{t('زبان و عددها', 'Language & numbers')}</h2>
              <Field label={t('زبان رابط', 'Interface language')}>
                <select
                  value={prefs.language}
                  onChange={(e) => set('language', e.target.value as Preferences['language'])}
                >
                  <option value="fa">فارسی</option>
                  <option value="en">English</option>
                </select>
              </Field>
              <Field label={t('نمایش عدد', 'Number format')}>
                <select
                  value={prefs.digits}
                  onChange={(e) => set('digits', e.target.value as Preferences['digits'])}
                >
                  <option value="fa">{t('فارسی: ۱۲۳', 'Persian: ۱۲۳')}</option>
                  <option value="en">{t('لاتین: 123', 'Latin: 123')}</option>
                </select>
              </Field>
            </section>
            <section className="panel">
              <h2>{t('صدا', 'Sound')}</h2>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={prefs.sound}
                  onChange={(e) => {
                    set('sound', e.target.checked);
                    if (e.target.checked) enableLocalAudio();
                  }}
                />
                {t('صدای پایان تایمر', 'Timer-end sound')}
              </label>
              <Field label={`${t('بلندی صدا', 'Volume')} · ${n(Math.round(prefs.volume * 100))}%`}>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={prefs.volume}
                  onChange={(e) => set('volume', Number(e.target.value))}
                />
              </Field>
              <Button
                variant="secondary"
                icon="volume"
                onClick={() => {
                  enableLocalAudio();
                  setTimeout(() => playLocalTone(prefs.volume), 80);
                }}
              >
                {t('پخش صدا', 'Play sound')}
              </Button>
              <p className="help-text">
                {t(
                  'صدای پایان تایمر بدون اینترنت پخش می‌شود. می‌توانی صدا را هر زمان خاموش کنی.',
                  'The timer alert works offline. You can turn sound off at any time.',
                )}
              </p>
            </section>
          </div>
        </div>
      )}
      {tab === 'workspaces' && (
        <>
          <section className="panel">
            <div className="section-heading">
              <h2>{t('فضاهای من', 'My workspaces')}</h2>
              <Button icon="plus" onClick={() => setCreating(true)}>
                {t('فضای جدید', 'New workspace')}
              </Button>
            </div>
            <p>
              {t(
                'هر فضا اطلاعات جداگانه‌ای در همین مرورگر دارد. رمزگذاری از اطلاعات ذخیره‌شده محافظت می‌کند، اما مرورگری که یک نفر کنترلش می‌کند، محیط امنی برای چند کاربر مستقل نیست.',
                'Each workspace keeps separate data in this browser. Encryption protects stored data, but a browser controlled by one person is not a secure environment for multiple independent users.',
              )}
            </p>
            <div className="workspace-list">
              {app.workspaces.map((workspace) => (
                <div key={workspace.id}>
                  <span className="workspace-symbol">
                    <Icon name={workspace.protection === 'encrypted' ? 'lock' : 'users'} />
                  </span>
                  <div>
                    <strong>{workspace.label}</strong>
                    <small>
                      {workspace.protection === 'encrypted'
                        ? t('رمزگذاری‌شده', 'Encrypted')
                        : t('بدون رمزگذاری', 'Unencrypted')}
                    </small>
                  </div>
                  {workspace.id === app.session?.workspaceId ? (
                    <Badge tone="good">{t('فضای فعلی', 'Current')}</Badge>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSwitching(workspace.id);
                        setPass('');
                      }}
                    >
                      {t('باز کردن', 'Open')}
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <Button icon="lock" variant="secondary" onClick={() => void app.lock()}>
              {t('قفل و بستن فضای فعلی', 'Lock & close current workspace')}
            </Button>
          </section>
          <div className="info-callout">
            <Icon name="shield" />
            <p>
              {t(
                'قفل در تب‌های دیگر همین فضا نیز اعمال می‌شود. رمز فراموش‌شده قابل بازیابی نیست. برای رمزگذاری اطلاعات یک فضای بدون رمز، پشتیبان بگیر و در یک فضای رمزگذاری‌شده جدید بازیابی کن.',
                'Locking also affects other tabs of this workspace. Forgotten passphrases cannot be recovered. To encrypt data in an unencrypted workspace, back it up and restore it into a new encrypted workspace.',
              )}
            </p>
          </div>
        </>
      )}
      {tab === 'backup' && <BackupPanel />}
      {tab === 'storage' && (
        <div className="settings-grid">
          <section className="panel">
            <div className="section-heading">
              <Icon name="shield" />
              <h2>{t('فضای ذخیره مرورگر', 'Browser storage')}</h2>
            </div>
            <StorageLocationInfo />
            <p>
              {status?.usage !== undefined && status?.quota !== undefined
                ? t(
                    `حدود ${(status.usage / 1048576).toFixed(1)} مگابایت از ${(status.quota / 1048576).toFixed(0)} مگابایت سهم اعلام‌شده مرورگر.`,
                    `Approximately ${(status.usage / 1048576).toFixed(1)} MiB of a browser-reported ${(status.quota / 1048576).toFixed(0)} MiB quota.`,
                  )
                : t(
                    'مرورگر اندازه قابل اتکایی گزارش نکرده است.',
                    'The browser did not report a storage estimate.',
                  )}
            </p>
            {status?.quota && status.usage !== undefined && (
              <progress
                max={status.quota}
                value={status.usage}
                aria-label={t('فضای مصرف‌شده', 'Storage used')}
              />
            )}
            <p>
              <Badge tone={status?.persisted ? 'good' : 'warn'}>
                {status?.persisted
                  ? t('درخواست ماندگاری پذیرفته شده', 'Persistence granted')
                  : t('ماندگاری تایید نشده', 'Persistence not granted')}
              </Badge>
            </p>
            <p className="help-text">
              {t(
                'این برآورد ممکن است فایل‌های آفلاین و سایت‌های دیگری با همین مبدا را هم شامل شود. پذیرفته شدن درخواست نگهداری، جلوی حذف اطلاعات توسط کاربر یا خرابی دستگاه را نمی‌گیرد.',
                'This estimate covers the browser origin and may include caches or other same-origin projects. Persistence does not prevent user deletion or device failure.',
              )}
            </p>
            <div className="actions">
              <Button
                variant="secondary"
                onClick={() => void app.store?.requestPersistence().then(refreshStorage).catch(app.report)}
              >
                {t('درخواست نگهداری پایدار', 'Request persistent storage')}
              </Button>
              <Button variant="ghost" onClick={refreshStorage}>
                {t('بررسی دوباره', 'Check again')}
              </Button>
            </div>
          </section>
          <section className="panel">
            <div className="section-heading">
              <Icon name="download" />
              <h2>{t('آمادگی آفلاین', 'Offline readiness')}</h2>
            </div>
            <Badge tone={offline.state === 'ready' ? 'good' : 'warn'}>
              {offline.state === 'ready'
                ? t('فایل‌های ضروری آماده‌اند', 'Essential files are ready')
                : offline.state === 'checking'
                  ? t('در حال بررسی…', 'Checking…')
                  : t('آمادگی کامل تایید نشده', 'Readiness not confirmed')}
            </Badge>
            {offline.assets !== undefined && (
              <p>
                {n(offline.assets)} {t('فایل ضروری در بسته', 'essential files in the bundle')}
              </p>
            )}
            <p>
              {t(
                'بعد از اولین آماده‌سازی، برنامه را ببند و یک بار بدون اینترنت باز کن. در دستگاه‌های سازگار، می‌توانی برنامه را از منوی مرورگر نصب کنی.',
                'After initial preparation, close the app and reopen it without internet. On supported devices, you can install the app from your browser menu.',
              )}
            </p>
            {offline.updateWaiting && (
              <p className="help-text">
                {t(
                  'یک بسته تازه منتظر فعال‌سازی است. ابتدا بازی را ذخیره و از داده پشتیبان بگیر؛ همه تب‌های برنامه را ببند و دوباره باز کن.',
                  'A new bundle is waiting. Save your game and back up first, then close every app tab and reopen.',
                )}
              </p>
            )}
            <Button variant="secondary" onClick={refreshStorage}>
              {t('بررسی فایل‌های آفلاین', 'Check offline files')}
            </Button>
          </section>
          <section className="panel danger-zone">
            <h2>{t('حذف کامل داده‌های این برنامه', 'Reset this app’s local data')}</h2>
            <p>
              {t(
                'تمام فضاها، بازی‌ها، تاریخچه و سناریوهای شخصی این نصب پاک می‌شوند. این کار بدون فایل پشتیبان قابل بازگشت نیست.',
                'All workspaces, games, history and personal scenarios for this installation will be removed. A backup is needed to recover them.',
              )}
            </p>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                setReset(true);
                setResetText('');
              }}
            >
              {t('شروع بازنشانی کامل', 'Start full reset')}
            </Button>
          </section>
        </div>
      )}
      <p className="help-text">
        <a href="./licenses/THIRD-PARTY-NOTICES.txt" target="_blank" rel="noopener noreferrer">
          {t('مجوز فونت‌ها و اجزای برنامه', 'Font and component licenses')}
        </a>
      </p>
      {creating && <CreateWorkspaceDialog onClose={() => setCreating(false)} />}
      {switching && (
        <Modal title={t('باز کردن فضای دیگر', 'Open another workspace')} onClose={() => setSwitching('')}>
          <p>{t('فضای فعلی ابتدا قفل می‌شود.', 'The current workspace will be locked first.')}</p>
          {app.workspaces.find((w) => w.id === switching)?.protection === 'encrypted' && (
            <Field label={t('عبارت عبور', 'Passphrase')}>
              <input
                type="password"
                autoComplete="current-password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </Field>
          )}
          <Button
            icon="unlock"
            disabled={app.saving}
            onClick={() =>
              void app.unlock(switching, pass || undefined).then((ok) => {
                if (ok) {
                  setSwitching('');
                  setPass('');
                }
              })
            }
          >
            {t('باز کردن', 'Open')}
          </Button>
        </Modal>
      )}
      {reset && (
        <Modal
          title={t('تایید حذف همه داده‌ها', 'Confirm deletion of all data')}
          onClose={() => setReset(false)}
        >
          <p>
            {t(
              'برای حذف تمام داده‌های این برنامه در این مرورگر، عبارت RESET را وارد کن. ابتدا پشتیبان را در جای دیگری ذخیره کن.',
              'To delete all this app’s data in this browser, type RESET. Save a backup elsewhere first.',
            )}
          </p>
          <Field label={t('عبارت تایید', 'Confirmation phrase')}>
            <input
              dir="ltr"
              autoComplete="off"
              value={resetText}
              onChange={(e) => setResetText(e.target.value)}
            />
          </Field>
          <Button variant="danger" disabled={resetText !== 'RESET'} onClick={() => void resetAll()}>
            {t('حذف کامل اطلاعات محلی', 'Delete all local data')}
          </Button>
        </Modal>
      )}
    </>
  );
}
function CreateWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { t } = usePrefs();
  const [name, setName] = useState(''),
    [encrypted, setEncrypted] = useState(true),
    [pass, setPass] = useState('');
  return (
    <Modal title={t('فضای جدید', 'New workspace')} onClose={onClose}>
      <Field label={t('نام فضا', 'Workspace name')}>
        <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </Field>
      <label className="check-field">
        <input type="checkbox" checked={encrypted} onChange={(e) => setEncrypted(e.target.checked)} />
        {t('رمزگذاری اطلاعات', 'Encrypt data')}
      </label>
      {encrypted && (
        <Field label={t('عبارت عبور: حداقل ۱۲ نویسه', 'Passphrase: at least 12 characters')}>
          <input
            type="password"
            autoComplete="new-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
        </Field>
      )}
      <p className="help-text">
        {t(
          'فضای فعلی قفل می‌شود. نام فضا رمزگذاری نمی‌شود؛ نام حساس انتخاب نکن.',
          'The current workspace will be locked. Workspace names are not encrypted; choose a non-sensitive label.',
        )}
      </p>
      <Button
        disabled={app.saving || !name.trim() || (encrypted && [...pass].length < 12)}
        icon="plus"
        onClick={() =>
          void app
            .createWorkspace(name, encrypted ? { mode: 'encrypted', passphrase: pass } : { mode: 'plain' })
            .then((ok) => {
              if (ok) {
                setPass('');
                onClose();
              }
            })
        }
      >
        {t('ساخت و باز کردن', 'Create & open')}
      </Button>
    </Modal>
  );
}
