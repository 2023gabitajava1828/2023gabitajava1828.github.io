import {
  Component,
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { AppProvider, useApp } from './AppProvider';
import { PreferencesProvider, usePrefs } from '../ui/preferences';
import { WorkspaceGate } from '../ui/WorkspaceGate';
import { Button, Empty } from '../ui/components';
import { Icon, type IconName } from '../ui/Icons';
import { ThemePicker } from '../ui/ThemePicker';
import { getOfflineStatus, type OfflineStatus } from '../offline/client';
import { Dashboard } from '../features/Dashboard';
const SetupPage = lazy(() =>
  import('../features/SetupPage').then((module) => ({ default: module.SetupPage })),
);
const GamePage = lazy(() => import('../features/GamePage').then((module) => ({ default: module.GamePage })));
const LibraryPage = lazy(() =>
  import('../features/LibraryPage').then((module) => ({ default: module.LibraryPage })),
);
const BuilderPage = lazy(() =>
  import('../features/BuilderPage').then((module) => ({ default: module.BuilderPage })),
);
const GroupsPage = lazy(() =>
  import('../features/GroupsPage').then((module) => ({ default: module.GroupsPage })),
);
const SettingsPage = lazy(() =>
  import('../features/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const StatsPage = lazy(() =>
  import('../features/StatsPage').then((module) => ({ default: module.StatsPage })),
);
const LearningPage = lazy(() =>
  import('../features/LearningPage').then((module) => ({ default: module.LearningPage })),
);
const PublicDisplay = lazy(() =>
  import('../features/PublicDisplay').then((module) => ({ default: module.PublicDisplay })),
);

function useRoute() {
  const read = () => window.location.hash.slice(1) || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const change = () => setRoute(read());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return {
    route,
    navigate: (path: string) => {
      window.location.hash = path;
    },
  };
}
function useOffline() {
  const [status, setStatus] = useState<OfflineStatus>({ state: 'checking' });
  useEffect(() => {
    let disposed = false;
    const check = () =>
      void getOfflineStatus().then((value) => {
        if (!disposed) setStatus(value);
      });
    check();
    navigator.serviceWorker?.addEventListener('controllerchange', check);
    return () => {
      disposed = true;
      navigator.serviceWorker?.removeEventListener('controllerchange', check);
    };
  }, []);
  return status;
}

export function App() {
  return (
    <PreferencesProvider>
      <Root />
    </PreferencesProvider>
  );
}
function Root() {
  const { t } = usePrefs();
  const { route, navigate } = useRoute(),
    offline = useOffline();
  if (route.startsWith('/public/')) {
    let workspaceId = '',
      gameId = '';
    try {
      const parts = route.slice('/public/'.length).split('/');
      workspaceId = decodeURIComponent(parts[0] || '');
      gameId = decodeURIComponent(parts[1] || '');
    } catch {}
    return (
      <PageErrorBoundary
        key={route}
        fallback={
          <main className="boot">
            <p role="alert">
              {t(
                'نمای عمومی باز نشد. صفحه را دوباره باز کن.',
                'The public display could not open. Reload this page.',
              )}
            </p>
            <Button onClick={() => window.location.reload()}>{t('بارگذاری دوباره', 'Reload')}</Button>
          </main>
        }
      >
        <Suspense
          fallback={
            <main className="boot" role="status">
              {t('باز کردن نمای عمومی…', 'Opening public display…')}
            </main>
          }
        >
          <PublicDisplay gameId={gameId} workspaceId={workspaceId} />
        </Suspense>
      </PageErrorBoundary>
    );
  }
  return (
    <AppProvider>
      <PrivateRoot route={route} navigate={navigate} offline={offline} />
    </AppProvider>
  );
}
function PrivateRoot(props: { route: string; navigate: (path: string) => void; offline: OfflineStatus }) {
  const app = useApp();
  const { t } = usePrefs();
  if (app.loading)
    return (
      <main className="boot">
        <img src="./icon.svg" width="72" height="72" alt="" />
        <p role="status">{t('در حال باز کردن اطلاعات محلی…', 'Opening local storage…')}</p>
      </main>
    );
  if (!app.session) return <WorkspaceGate key={app.workspaces.map((w) => w.id).join(',')} />;
  return <Shell key={app.session.workspaceId} {...props} />;
}

function Shell({
  route,
  navigate,
  offline,
}: {
  route: string;
  navigate: (path: string) => void;
  offline: OfflineStatus;
}) {
  const app = useApp();
  const { t, prefs, setPrefs } = usePrefs();
  const [menu, setMenu] = useState(false),
    mainRef = useRef<HTMLElement>(null),
    menuButtonRef = useRef<HTMLButtonElement>(null),
    sidebarRef = useRef<HTMLElement>(null),
    restoreFocusRef = useRef<'menu' | 'main' | null>(null);
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 900px)').matches);
  const [path, query = ''] = route.split('?');
  const parameters = new URLSearchParams(query);
  const go = (next: string) => {
    if (menu && next === route) restoreFocusRef.current = 'main';
    setMenu(false);
    navigate(next);
    if (!menu && next === route) mainRef.current?.focus({ preventScroll: true });
  };
  const closeMenu = () => {
    restoreFocusRef.current = 'menu';
    setMenu(false);
  };
  useEffect(() => {
    const media = matchMedia('(max-width: 900px)');
    const update = () => {
      if (media.matches && sidebarRef.current?.contains(document.activeElement)) {
        restoreFocusRef.current = 'menu';
      }
      setCompact(media.matches);
      setMenu(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (menu || !restoreFocusRef.current) return;
    const target = restoreFocusRef.current === 'main' ? mainRef.current : menuButtonRef.current;
    target?.focus({ preventScroll: true });
    restoreFocusRef.current = null;
  }, [menu, compact]);
  useEffect(() => {
    if (!menu) return;
    sidebarRef.current?.querySelector<HTMLButtonElement>('nav button')?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        restoreFocusRef.current = 'menu';
        setMenu(false);
      }
      if (event.key === 'Tab') {
        const controls = sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])');
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [menu]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    mainRef.current?.focus({ preventScroll: true });
  }, [path]);
  const nav: { path: string; label: string; icon: IconName }[] = [
    { path: '/', label: t('بازی‌ها', 'Games'), icon: 'home' },
    { path: '/scenarios', label: t('سناریوها', 'Scenarios'), icon: 'cards' },
    { path: '/roles', label: t('نقش‌ها', 'Roles'), icon: 'mask' },
    { path: '/builder', label: t('سناریوساز', 'Scenario builder'), icon: 'spark' },
    { path: '/groups', label: t('گروه‌ها', 'Groups'), icon: 'users' },
    { path: '/stats', label: t('آمار', 'Statistics'), icon: 'chart' },
    { path: '/learn', label: t('آموزش', 'Learn'), icon: 'book' },
    { path: '/settings', label: t('تنظیمات', 'Settings'), icon: 'settings' },
  ];
  const pageLabel =
    path === '/new'
      ? t('بازی جدید', 'New game')
      : path.startsWith('/game/')
        ? t('مدیریت بازی', 'Manage game')
        : (nav.find((item) => path === item.path || (item.path !== '/' && path.startsWith(`${item.path}/`)))
            ?.label ?? t('مافیابازی', 'Mafia Play'));
  let content: ReactNode;
  if (path === '/') content = <Dashboard navigate={go} />;
  else if (path === '/new')
    content = (
      <SetupPage
        key={parameters.get('copy') || parameters.get('favorite') || 'new'}
        navigate={go}
        copyId={parameters.get('copy') || undefined}
        favoriteId={parameters.get('favorite') || undefined}
      />
    );
  else if (path.startsWith('/game/')) {
    const game = app.games.find((g) => g.id === path.slice(6));
    content = game ? (
      <GamePage key={game.id} game={game} navigate={go} />
    ) : (
      <Empty
        title={t('بازی در این فضا پیدا نشد', 'Game not found in this workspace')}
        action={<Button onClick={() => go('/')}>{t('بازگشت به بازی‌ها', 'Back to games')}</Button>}
      >
        {t(
          'ممکن است بازی در فضای دیگری باشد یا حذف شده باشد.',
          'The game may be in a different workspace or may have been deleted.',
        )}
      </Empty>
    );
  } else if (path === '/scenarios') content = <LibraryPage kind="scenarios" navigate={go} />;
  else if (path === '/roles') content = <LibraryPage kind="roles" navigate={go} />;
  else if (path === '/builder' || path.startsWith('/builder/')) {
    let scenarioId: string | undefined;
    try {
      scenarioId = path.slice(9) ? decodeURIComponent(path.slice(9)) : undefined;
    } catch {}
    content = <BuilderPage key={scenarioId || 'new'} scenarioId={scenarioId} navigate={go} />;
  } else if (path === '/groups') content = <GroupsPage navigate={go} />;
  else if (path === '/stats') content = <StatsPage />;
  else if (path === '/learn') content = <LearningPage navigate={go} />;
  else if (path.startsWith('/settings'))
    content = <SettingsPage key={path} initialTab={path.split('/')[2] || 'display'} />;
  else
    content = (
      <Empty
        title={t('این صفحه پیدا نشد', 'This page was not found')}
        action={<Button onClick={() => go('/')}>{t('بازگشت به بازی‌ها', 'Back to games')}</Button>}
      >
        {t('از فهرست برنامه یک بخش را انتخاب کن.', 'Choose a section from the app menu.')}
      </Empty>
    );
  return (
    <div className="app-shell">
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          mainRef.current?.focus();
        }}
      >
        {t('رفتن به محتوای اصلی', 'Skip to main content')}
      </a>
      {menu && (
        <button
          className="nav-backdrop"
          tabIndex={-1}
          aria-label={t('بستن فهرست', 'Close navigation')}
          onClick={closeMenu}
        />
      )}
      <aside
        id="app-navigation"
        ref={sidebarRef}
        inert={compact && !menu}
        className={`sidebar ${menu ? 'sidebar-open' : ''}`}
        role={compact && menu ? 'dialog' : undefined}
        aria-modal={compact && menu ? true : undefined}
        aria-label={t('منوی اصلی', 'Navigation')}
      >
        {compact && (
          <button
            className="icon-button sidebar-close"
            aria-label={t('بستن فهرست', 'Close navigation')}
            onClick={closeMenu}
          >
            <Icon name="close" />
          </button>
        )}
        <button className="brand" onClick={() => go('/')}>
          <span className="brand-icon">
            <Icon name="mask" size={29} />
          </span>
          <span>
            <strong>{t('مافیابازی', 'Mafia Play')}</strong>
            <small>{t('همراه گرداننده', 'Moderator companion')}</small>
          </span>
        </button>
        <div className="sidebar-divider" />
        <div className="sidebar-label">{t('منوی اصلی', 'Navigation')}</div>
        <nav aria-label={t('فهرست اصلی', 'Main navigation')}>
          {nav.map((item) => (
            <button
              key={item.path}
              aria-current={
                path === item.path || (item.path !== '/' && path.startsWith(`${item.path}/`))
                  ? 'page'
                  : undefined
              }
              onClick={() => go(item.path)}
            >
              <Icon name={item.icon} size={21} />
              <span>{item.label}</span>
              {path === item.path && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-note">
            <Icon name="shield" size={23} />
            <strong>{t('بازی‌ها روی دستگاه شما', 'Saved on your device')}</strong>
            <p>
              {t(
                'برای نگهداری بازی‌ها، هر از گاهی پشتیبان بگیر.',
                'Keep a backup of your games from time to time.',
              )}
            </p>
          </div>
          <button className="workspace-chip" onClick={() => go('/settings/workspaces')}>
            <span className="workspace-symbol">
              <Icon name={app.workspace?.protection === 'encrypted' ? 'lock' : 'users'} size={19} />
            </span>
            <span>
              <strong>{app.workspace?.label}</strong>
              <small>{t('مجموعه بازی‌ها', 'Game collection')}</small>
            </span>
            <Icon name="settings" size={17} />
          </button>
          <button className="button button-ghost sidebar-lock" onClick={() => void app.lock()}>
            <Icon name="lock" size={18} />
            {t('بستن مجموعه', 'Close collection')}
          </button>
        </div>
      </aside>
      <div className="app-main" inert={compact && menu}>
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button mobile-menu"
              ref={menuButtonRef}
              aria-label={t('باز کردن فهرست', 'Open navigation')}
              aria-expanded={menu}
              aria-controls="app-navigation"
              onClick={() => setMenu(!menu)}
            >
              <Icon name="menu" />
            </button>
            <div className="topbar-heading">
              <strong className="topbar-context">{pageLabel}</strong>
              <span className="header-save-state" role="status">
                {app.saving ? t('در حال ذخیره…', 'Saving…') : t('ذخیره خودکار', 'Autosave on')}
              </span>
            </div>
          </div>
          <div className="topbar-actions">
            <button
              className="offline-pill"
              onClick={() => go('/settings/storage')}
              title={t('وضعیت فایل‌های ضروری', 'Essential file status')}
            >
              <span className={`status-dot ${offline.state === 'ready' ? '' : 'status-pending'}`} />
              <span>
                {offline.state === 'ready'
                  ? t('آماده آفلاین', 'Offline ready')
                  : t('بررسی آفلاین', 'Offline status')}
              </span>
            </button>
            <button
              className="icon-button language-button"
              aria-label={t('تغییر زبان به انگلیسی', 'Switch language to Persian')}
              onClick={() => setPrefs({ language: prefs.language === 'fa' ? 'en' : 'fa' })}
            >
              {prefs.language === 'fa' ? 'EN' : 'فا'}
            </button>
            <ThemePicker />
            <button
              className="icon-button header-lock"
              aria-label={t('بستن مجموعه بازی‌ها', 'Close game collection')}
              onClick={() => void app.lock()}
            >
              <Icon name="lock" size={20} />
            </button>
          </div>
        </header>
        <main id="main-content" ref={mainRef} tabIndex={-1} className="main-content">
          {app.notice && (
            <div
              className={`notice notice-${app.notice.tone}`}
              role={app.notice.tone === 'danger' ? 'alert' : 'status'}
            >
              <Icon name={app.notice.tone === 'good' ? 'check' : 'shield'} size={22} />
              <div>
                {app.notice.text}
                {app.notice.code && (
                  <details className="notice-details">
                    <summary>{t('جزئیات', 'Details')}</summary>
                    <small dir="ltr">{app.notice.code}</small>
                  </details>
                )}
              </div>
              <button
                className="icon-button"
                aria-label={t('بستن پیام', 'Dismiss message')}
                onClick={app.clearNotice}
              >
                <Icon name="close" size={18} />
              </button>
              {app.notice.code === 'REVISION_CONFLICT' && (
                <Button variant="secondary" onClick={() => void app.refresh()}>
                  {t('بارگذاری وضعیت تازه', 'Reload latest state')}
                </Button>
              )}
            </div>
          )}
          <PageErrorBoundary
            key={path}
            fallback={
              <Empty
                icon="shield"
                title={t('این صفحه کامل باز نشد', 'This page could not be opened')}
                action={
                  <div className="actions" style={{ justifyContent: 'center' }}>
                    <Button onClick={() => window.location.reload()}>{t('بارگذاری دوباره', 'Reload')}</Button>
                    <Button variant="secondary" onClick={() => go('/')}>
                      {t('بازگشت به بازی‌ها', 'Back to games')}
                    </Button>
                  </div>
                }
              >
                {t('این بخش باز نشد. دوباره تلاش کن.', 'This section did not load. Please try again.')}
              </Empty>
            }
          >
            <Suspense
              fallback={
                <div className="loading-state" role="status">
                  {t('باز کردن بخش…', 'Opening section…')}
                </div>
              }
            >
              {content}
            </Suspense>
          </PageErrorBoundary>
        </main>
        <footer className="app-footer">
          <span>{t('مافیابازی', 'Mafia Play')}</span>
        </footer>
      </div>
      <nav
        className="mobile-bottom-nav"
        inert={compact && menu}
        aria-label={t('دسترسی سریع', 'Quick navigation')}
      >
        {[
          { path: '/', label: t('بازی‌ها', 'Games'), icon: 'home' as const },
          { path: '/scenarios', label: t('سناریو', 'Scenarios'), icon: 'cards' as const },
          { path: '/new', label: t('بازی جدید', 'New game'), icon: 'plus' as const },
          { path: '/learn', label: t('آموزش', 'Learn'), icon: 'book' as const },
          { path: '/settings', label: t('تنظیمات', 'Settings'), icon: 'settings' as const },
        ].map((item) => (
          <button
            key={item.path}
            className={item.path === '/new' ? 'mobile-create' : ''}
            aria-current={path === item.path ? 'page' : undefined}
            onClick={() => go(item.path)}
          >
            <Icon name={item.icon} size={22} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
class PageErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Never send state, role payloads or telemetry. */
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
