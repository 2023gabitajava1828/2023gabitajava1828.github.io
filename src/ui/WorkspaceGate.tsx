import { useState } from 'react';
import { useApp } from '../app/AppProvider';
import { usePrefs } from './preferences';
import { Button, Field } from './components';
import { Icon } from './Icons';
import { ThemePicker } from './ThemePicker';
import { StorageLocationInfo } from './StorageLocationInfo';

export function WorkspaceGate() {
  const app = useApp(),
    { t, prefs, setPrefs } = usePrefs();
  const [name, setName] = useState(t('بازی‌های من', 'My games')),
    [pass, setPass] = useState(''),
    [encrypted, setEncrypted] = useState(false),
    [selected, setSelected] = useState(app.workspaces[0]?.id || ''),
    [creating, setCreating] = useState(!app.workspaces.length);
  if (app.loading)
    return (
      <main className="boot">
        <img src="./icon.svg" width="72" height="72" alt="" />
        <p>{t('در حال باز کردن اطلاعات محلی…', 'Opening local storage…')}</p>
      </main>
    );
  return (
    <main className="welcome">
      <header className="welcome-topbar">
        <strong className="welcome-brand">
          <Icon name="mask" size={24} />
          {t('مافیابازی', 'Mafia Play')}
        </strong>
        <div className="welcome-language">
          <ThemePicker />
          <Button
            variant="ghost"
            onClick={() =>
              setPrefs({
                language: prefs.language === 'fa' ? 'en' : 'fa',
                digits: prefs.language === 'fa' ? 'en' : 'fa',
              })
            }
          >
            {prefs.language === 'fa' ? 'English' : 'فارسی'}
          </Button>
        </div>
      </header>
      <div className="welcome-art" aria-hidden="true">
        <div className="orb orb-one" />
        <div className="orb orb-two" />
        <img src="./icon.svg" width="112" height="112" />
        <h1>{t('مافیابازی', 'Mafia Play')}</h1>
        <p>{t('بازی‌ها، نقش‌ها و روایت هر جلسه', 'Your games, roles and every session’s story')}</p>
        <div className="welcome-pill">
          <Icon name="shield" />
          {t('اطلاعات بازی در دستگاه شما', 'Game data stays on your device')}
        </div>
      </div>
      <section className="welcome-panel">
        <h2>
          {creating ? t('برای یک بازی خوب آماده‌ای؟', 'Ready for a game?') : t('خوش برگشتی', 'Welcome back')}
        </h2>
        <p className="muted">
          {creating
            ? t(
                'مجموعه‌ات را بساز و اولین بازی را آماده کن. نیازی به ثبت‌نام نیست.',
                'Create your collection and set up your first game. No sign-up needed.',
              )
            : t('مجموعه بازی‌هایت را انتخاب کن و ادامه بده.', 'Choose your game collection to continue.')}
        </p>
        {app.notice && (
          <div className="notice notice-danger" role="alert">
            {app.notice.text}
            {app.notice.code && (
              <small>
                <bdi>{app.notice.code}</bdi>
              </small>
            )}
            {['STORAGE_BLOCKED', 'DATABASE_CLOSED'].includes(app.notice.code || '') && (
              <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
                {t('بارگذاری دوباره برنامه', 'Reload the app')}
              </Button>
            )}
          </div>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = creating
              ? await app.createWorkspace(
                  name,
                  encrypted ? { mode: 'encrypted', passphrase: pass } : { mode: 'plain' },
                )
              : await app.unlock(selected, pass || undefined);
            if (ok) setPass('');
          }}
        >
          {creating ? (
            <>
              <Field label={t('نام مجموعه', 'Collection name')}>
                <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <label className="check-field">
                <input type="checkbox" checked={encrypted} onChange={(e) => setEncrypted(e.target.checked)} />
                <span>{t('برای مجموعه رمز بگذار', 'Protect this collection with a passphrase')}</span>
              </label>
            </>
          ) : (
            <Field label={t('مجموعه بازی‌ها', 'Game collection')}>
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {app.workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                    {w.protection === 'encrypted' ? ' · ' + t('رمزگذاری‌شده', 'Encrypted') : ''}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {(creating
            ? encrypted
            : app.workspaces.find((w) => w.id === selected)?.protection === 'encrypted') && (
            <Field
              label={t('عبارت عبور', 'Passphrase')}
              hint={
                creating
                  ? t(
                      'حداقل دوازده نویسه. بازیابی رمز از سرور وجود ندارد.',
                      'At least twelve characters. There is no server password recovery.',
                    )
                  : undefined
              }
            >
              <input
                type="password"
                autoComplete={creating ? 'new-password' : 'current-password'}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                required
                minLength={creating ? 12 : undefined}
              />
            </Field>
          )}
          <Button
            type="submit"
            icon={creating ? 'plus' : 'unlock'}
            disabled={app.saving || !app.store}
            className="full"
          >
            {app.saving
              ? t('در حال آماده‌سازی…', 'Preparing…')
              : creating
                ? t('شروع کنیم', 'Get started')
                : t('ورود به بازی‌ها', 'Open my games')}
          </Button>
        </form>
        {app.workspaces.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => {
              setCreating(!creating);
              setPass('');
            }}
          >
            {creating
              ? t('باز کردن مجموعه موجود', 'Open an existing collection')
              : t('ساخت مجموعه جدید', 'Create another collection')}
          </Button>
        )}
        <p className="privacy-note">
          {t(
            'بازی‌ها روی همین دستگاه ذخیره می‌شوند. برای نگهداری آن‌ها پشتیبان بگیر.',
            'Games are saved on this device. Keep a backup to protect them.',
          )}
        </p>
        <StorageLocationInfo />
        <details className="privacy-details">
          <summary>{t('درباره ذخیره و حریم خصوصی', 'Storage and privacy')}</summary>
          <p>
            {t(
              'پاک کردن داده مرورگر می‌تواند بازی‌ها را حذف کند. مجموعه بدون رمز از اطلاعات در برابر افراد دارای دسترسی به همین مرورگر محافظت نمی‌کند.',
              'Clearing browser data can remove your games. An unencrypted collection does not protect data from someone who controls this browser.',
            )}
          </p>
        </details>
      </section>
    </main>
  );
}
