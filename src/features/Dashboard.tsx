import { useMemo, useState } from 'react';
import { useApp } from '../app/AppProvider';
import type { GameState } from '../domain/types';
import { Badge, Button, Confirm, Empty, Field, Modal, PageTitle, Search } from '../ui/components';
import { Icon } from '../ui/Icons';
import { RoleGlyph } from '../ui/RoleGlyph';
import { usePrefs } from '../ui/preferences';

export function Dashboard({ navigate }: { navigate: (path: string) => void }) {
  const app = useApp();
  const { t, n, date, prefs } = usePrefs();
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all'),
    [removing, setRemoving] = useState<GameState | null>(null),
    [editing, setEditing] = useState<GameState | null>(null),
    [name, setName] = useState(''),
    [category, setCategory] = useState('');
  const live = app.games.filter((g) => ['active', 'paused', 'setup'].includes(g.lifecycle));
  const finished = app.games.filter((g) => g.outcome !== null);
  const recentGame = [...live].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const games = useMemo(
    () =>
      app.games.filter(
        (g) =>
          (filter === 'archived' ? g.lifecycle === 'archived' : g.lifecycle !== 'archived') &&
          (filter === 'all' || filter === 'archived' || g.lifecycle === filter) &&
          `${g.name} ${g.category || ''} ${g.scenario.name.fa} ${g.scenario.name.en}`
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase()),
      ),
    [app.games, filter, query],
  );
  const status = (game: GameState) =>
    ({
      setup: t('آماده‌سازی', 'Setup'),
      active: t('در حال بازی', 'In progress'),
      paused: t('متوقف', 'Paused'),
      finished: t('پایان‌یافته', 'Finished'),
      archived: t('آرشیو', 'Archived'),
    })[game.lifecycle];
  const edit = async () => {
    if (!editing) return;
    let updated = editing;
    if (name !== editing.name) {
      const result = await app.command(updated, { type: 'rename-game', name });
      if (!result) return;
      updated = result;
    }
    if ((category.trim() || null) !== updated.category) {
      const result = await app.command(updated, { type: 'set-category', category: category.trim() || null });
      if (!result) return;
    }
    setEditing(null);
  };
  return (
    <>
      <section className="lobby-hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="tiny-diamond" />
            {t('همراه گرداننده', 'Your moderator companion')}
          </div>
          <h1>{t('بازی مافیا', 'Mafia night')}</h1>
          <p>
            {t(
              'بازی جدید بساز یا بازی قبلی را ادامه بده. نقش‌ها و پیشرفت بازی روی همین دستگاه ذخیره می‌شوند.',
              'Create a new game or pick up where you left off. Roles and progress stay on this device.',
            )}
          </p>
          <div className="actions">
            <Button icon="plus" onClick={() => navigate('/new')}>
              {t('بازی جدید', 'New game')}
            </Button>
            {recentGame ? (
              <Button variant="secondary" icon="play" onClick={() => navigate(`/game/${recentGame.id}`)}>
                {t('ادامه بازی اخیر', 'Continue last game')}
              </Button>
            ) : (
              <Button variant="secondary" icon="book" onClick={() => navigate('/learn')}>
                {t('راهنمای شروع', 'Getting started')}
              </Button>
            )}
          </div>
          {recentGame && (
            <p className="lobby-resume">
              {t('آخرین بازی', 'Last game')}: <bdi>{recentGame.name}</bdi>
            </p>
          )}
        </div>
        <div className="hero-art" aria-hidden="true">
          <svg className="hero-city" viewBox="0 0 360 250" fill="none">
            <path
              d="M5 235V120h35V94h17v141m12 0V57h38v178m12 0V100h28V76h16v159m18 0V35h35v200m15 0V79h44v156m16 0V109h38v126m10 0V145h24v90"
              fill="currentColor"
            />
            <path
              d="M79 74h7m9 0h5m-21 17h7m9 0h5m93-37h7m-7 20h7m-7 20h7m42 7h7m10 0h7m-24 20h7m10 0h7"
              stroke="#b79359"
              strokeWidth="3"
            />
            <circle cx="135" cy="37" r="17" stroke="#b79359" />
            <path d="M5 235h350" stroke="#b79359" />
          </svg>
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="hero-card hero-card-back">
            <RoleGlyph name="detective" size={92} />
            <span className="hero-role-label">{t('کارآگاه', 'Detective')}</span>
          </div>
          <div className="hero-card hero-card-front">
            <span className="card-corner">
              <Icon name="mask" size={18} />
            </span>
            <RoleGlyph name="mafia boss" size={108} />
            <span className="hero-role-label">{t('رئیس مافیا', 'Mafia boss')}</span>
            <span className="card-ornament">◆</span>
          </div>
          <div className="art-spark spark-one" />
          <div className="art-spark spark-two" />
        </div>
      </section>
      <div className="stats-grid">
        <div className="stat">
          <span className="stat-icon">
            <Icon name="play" />
          </span>
          <div>
            <strong>{n(live.length)}</strong>
            <span>{t('بازی در جریان', 'Open games')}</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon">
            <Icon name="check" />
          </span>
          <div>
            <strong>{n(finished.length)}</strong>
            <span>{t('بازی پایان‌یافته', 'Finished games')}</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon">
            <Icon name="users" />
          </span>
          <div>
            <strong>{n(app.groups.length)}</strong>
            <span>{t('گروه بازیکنان', 'Player groups')}</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon">
            <Icon name="cards" />
          </span>
          <div>
            <strong>{n(app.scenarios.length)}</strong>
            <span>{t('سناریوی شخصی', 'Personal scenarios')}</span>
          </div>
        </div>
      </div>
      <PageTitle
        level={2}
        title={t('بازی‌های من', 'My games')}
        description={t(
          'برای ورود به پنل گرداننده، یک بازی را باز کن.',
          'Open a game to enter its moderator dashboard.',
        )}
        actions={
          <Button variant="ghost" icon="upload" onClick={() => navigate('/settings/backup')}>
            {t('بازیابی پشتیبان', 'Restore backup')}
          </Button>
        }
      />
      <div className="toolbar">
        <div className="segmented" aria-label={t('فیلتر بازی‌ها', 'Game filter')}>
          {[
            ['all', t('همه', 'All')],
            ['active', t('در جریان', 'Live')],
            ['paused', t('متوقف', 'Paused')],
            ['setup', t('آماده‌سازی', 'Setup')],
            ['finished', t('پایان‌یافته', 'Finished')],
            ['archived', t('آرشیو', 'Archive')],
          ].map(([value, label]) => (
            <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
        <Search
          value={query}
          onChange={setQuery}
          placeholder={t('نام بازی یا سناریو…', 'Search games or scenarios…')}
        />
      </div>
      {games.length ? (
        <div className="game-grid">
          {games.map((game) => (
            <article
              className={`game-card phase-${game.scenario.phases.find((p) => p.id === game.phase?.phaseId)?.kind || 'setup'}`}
              key={game.id}
            >
              <div className="game-card-top">
                <span className="game-emblem">
                  <Icon
                    name={
                      game.phase &&
                      game.scenario.phases.find((p) => p.id === game.phase?.phaseId)?.kind === 'night'
                        ? 'moon'
                        : 'mask'
                    }
                    size={28}
                  />
                </span>
                <Badge
                  tone={
                    game.lifecycle === 'active' ? 'good' : game.lifecycle === 'paused' ? 'warn' : 'neutral'
                  }
                >
                  {status(game)}
                </Badge>
              </div>
              <h2>
                <button className="text-button" onClick={() => navigate(`/game/${game.id}`)}>
                  {game.name}
                </button>
              </h2>
              <p className="muted">
                {game.scenario.name[prefs.language]} · {n(game.players.length)} {t('نفر', 'players')}
              </p>
              <div className="game-meta">
                {game.category && <Badge>{game.category}</Badge>}
                <span>{date(game.updatedAt)}</span>
              </div>
              <div className="card-divider" />
              <div className="game-card-actions">
                <Button
                  variant="secondary"
                  icon={game.lifecycle === 'finished' ? 'chart' : 'play'}
                  onClick={() => navigate(`/game/${game.id}`)}
                >
                  {game.lifecycle === 'finished'
                    ? t('گزارش بازی', 'Game report')
                    : game.lifecycle === 'setup'
                      ? t('آماده‌سازی بازی', 'Prepare game')
                      : t('ادامه بازی', 'Continue game')}
                </Button>
                <details className="menu">
                  <summary className="icon-button" aria-label={t('گزینه‌های بازی', 'Game options')}>
                    <Icon name="settings" size={19} />
                  </summary>
                  <div className="menu-items">
                    <button
                      onClick={() => {
                        setEditing(game);
                        setName(game.name);
                        setCategory(game.category || '');
                      }}
                    >
                      {t('نام و دسته', 'Name & category')}
                    </button>
                    <button onClick={() => navigate(`/new?copy=${encodeURIComponent(game.id)}`)}>
                      {t('کپی تنظیمات', 'Copy setup')}
                    </button>
                    <button
                      onClick={() =>
                        void app.command(game, {
                          type: game.lifecycle === 'archived' ? 'unarchive-game' : 'archive-game',
                        })
                      }
                    >
                      {game.lifecycle === 'archived'
                        ? t('خروج از آرشیو', 'Unarchive')
                        : t('آرشیو', 'Archive')}
                    </button>
                    <button className="danger-text" onClick={() => setRemoving(game)}>
                      {t('حذف بازی', 'Delete game')}
                    </button>
                  </div>
                </details>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title={
            query
              ? t('بازی پیدا نشد', 'No matching games')
              : filter !== 'all'
                ? t('بازی‌ای در این بخش نیست', 'No games in this section')
                : t('هنوز بازی نساخته‌ای', 'No games yet')
          }
          icon="cards"
          action={
            <Button icon="plus" onClick={() => navigate('/new')}>
              {t('بازی جدید', 'New game')}
            </Button>
          }
        >
          {query || filter !== 'all'
            ? t('نام یا فیلتر را تغییر بده.', 'Try another name or filter.')
            : t(
                'نام بازیکنان و ترکیب نقش‌ها را مشخص کن تا وارد پنل گرداننده شوی.',
                'Choose the players and roles to open your moderator dashboard.',
              )}
        </Empty>
      )}
      <div className="quick-links">
        <button onClick={() => navigate('/learn')}>
          <Icon name="book" size={28} />
          <span>
            <strong>{t('اولین بار گرداننده‌ای؟', 'Your first time moderating?')}</strong>
            <small>{t('راهنمای کوتاه و آفلاین را بخوان', 'Read the short offline guide')}</small>
          </span>
        </button>
        <button onClick={() => navigate('/builder')}>
          <Icon name="spark" size={28} />
          <span>
            <strong>{t('سناریوی خودت را بساز', 'Create your own scenario')}</strong>
            <small>{t('تیم، نقش و مرحله‌های شخصی', 'Your teams, roles and phases')}</small>
          </span>
        </button>
      </div>
      {removing && (
        <Confirm
          title={t('حذف این بازی؟', 'Delete this game?')}
          description={t(
            'بازی و تاریخچه آن از این فضای محلی حذف می‌شود. اگر به آن نیاز داری، ابتدا پشتیبان بگیر.',
            'The game and its history will be removed from this workspace. Export a backup first if you need to keep it.',
          )}
          busy={app.saving}
          onClose={() => setRemoving(null)}
          onConfirm={() => void app.deleteGame(removing).then(() => setRemoving(null))}
        />
      )}
      {editing && (
        <Modal title={t('نام و دسته بازی', 'Game name & category')} onClose={() => setEditing(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void edit();
            }}
          >
            <Field label={t('نام بازی', 'Game name')}>
              <input
                autoFocus
                value={name}
                placeholder={t('مثلا: مافیای جمعه‌شب', 'e.g. Friday Mafia night')}
                required
                maxLength={160}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={t('دسته اختیاری', 'Optional category')}>
              <input
                value={category}
                placeholder={t('مثلا: دوستان یا باشگاه', 'e.g. Friends or club')}
                maxLength={100}
                onChange={(e) => setCategory(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={app.saving}>
              {t('ذخیره تغییرات', 'Save changes')}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
