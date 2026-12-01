import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../domain/types';
import { projectPublicGame } from '../domain';
import { Icon } from '../ui/Icons';
import { usePrefs } from '../ui/preferences';
import { Timer } from '../ui/Timer';
import {
  PUBLIC_HEARTBEAT_MS,
  PUBLIC_STATE_REQUEST,
  PublicSubscription,
  parsePublicChannelMessage,
  publicChannelName,
  publicStateMessage,
  type PublicStateMessage,
  type PublicSubscriptionSnapshot,
  type PublicSubscriptionUpdate,
} from '../app/public-channel';

export function usePublicProjection(game: GameState, workspaceId: string) {
  const latest = useRef({ game, workspaceId });
  latest.current = { game, workspaceId };
  const channel = useRef<{ name: string; publish: () => void } | null>(null);
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return;
    const name = publicChannelName(workspaceId, game.id),
      connection = new BroadcastChannel(name);
    let publisherId: string | null = crypto.randomUUID(),
      active = true,
      cached: PublicStateMessage | null = null;
    const publish = () => {
      const current = latest.current;
      if (!active || !publisherId || current.workspaceId !== workspaceId || current.game.id !== game.id)
        return;
      if (!cached || cached.revision !== current.game.revision)
        cached = publicStateMessage(publisherId, current.game.revision, projectPublicGame(current.game));
      connection.postMessage(cached);
    };
    const closed = () => {
      if (publisherId) {
        connection.postMessage({ type: 'public-closed', publisherId });
        publisherId = null;
        cached = null;
      }
    };
    const resumed = () => {
      if (!publisherId) publisherId = crypto.randomUUID();
      publish();
    };
    channel.current = { name, publish };
    connection.onmessage = (event) => {
      if (parsePublicChannelMessage(event.data, game.id)?.type === 'request-public-state') publish();
    };
    const heartbeat = window.setInterval(publish, PUBLIC_HEARTBEAT_MS);
    window.addEventListener('pagehide', closed);
    window.addEventListener('pageshow', resumed);
    publish();
    return () => {
      closed();
      active = false;
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', closed);
      window.removeEventListener('pageshow', resumed);
      connection.close();
      if (channel.current?.name === name) channel.current = null;
    };
  }, [game.id, workspaceId]);
  useEffect(() => {
    if (channel.current?.name === publicChannelName(workspaceId, game.id)) channel.current.publish();
  }, [game, workspaceId]);
}

const waiting: PublicSubscriptionSnapshot = Object.freeze({
  view: null,
  revision: null,
  connected: false,
  publisherCount: 0,
});
/** This recipient has no database/session; only validated public projections. */
export function PublicDisplay({ gameId, workspaceId }: { gameId: string; workspaceId: string }) {
  const { t, n, prefs, setPrefs } = usePrefs();
  const name = publicChannelName(workspaceId, gameId);
  const [received, setReceived] = useState<{ name: string; snapshot: PublicSubscriptionSnapshot } | null>(
    null,
  );
  const { view, connected } = received?.name === name ? received.snapshot : waiting;
  useEffect(() => {
    setReceived({ name, snapshot: waiting });
    if (!('BroadcastChannel' in window)) return;
    const channel = new BroadcastChannel(name),
      subscription = new PublicSubscription(gameId);
    let active = true,
      lastRequest = -Infinity,
      scheduled: ReturnType<typeof setTimeout> | null = null;
    const request = () => {
      if (!active) return;
      const delay = Math.max(0, 500 - (performance.now() - lastRequest));
      if (delay) {
        if (scheduled === null)
          scheduled = setTimeout(() => {
            scheduled = null;
            request();
          }, delay);
        return;
      }
      lastRequest = performance.now();
      channel.postMessage(PUBLIC_STATE_REQUEST);
    };
    const receive = (update: PublicSubscriptionUpdate) => {
      if (!active) return;
      if (update.changed) setReceived({ name, snapshot: update.snapshot });
      if (update.requestRefresh) request();
    };
    channel.onmessage = (event) => receive(subscription.receive(event.data, performance.now()));
    channel.onmessageerror = request;
    const interval = window.setInterval(() => {
      receive(subscription.expire(performance.now()));
      if (!subscription.snapshot.connected) request();
    }, PUBLIC_HEARTBEAT_MS);
    window.addEventListener('focus', request);
    window.addEventListener('pageshow', request);
    request();
    return () => {
      active = false;
      if (scheduled !== null) clearTimeout(scheduled);
      window.clearInterval(interval);
      window.removeEventListener('focus', request);
      window.removeEventListener('pageshow', request);
      channel.close();
    };
  }, [gameId, name]);
  const winners =
    view?.outcome?.kind === 'winners'
      ? [
          ...view.outcome.winnerTeamNames.map((team) => team[prefs.language]),
          ...view.outcome.winnerPlayerIds.map((id) => view.players.find((player) => player.id === id)!.name),
        ]
      : [];
  return (
    <main className="public-display">
      <header className="public-header">
        <div className="brand">
          <Icon name="mask" size={32} />
          <strong>{t('مافیابازی', 'Mafia Play')}</strong>
        </div>
        <button
          className="button button-ghost"
          lang={prefs.language === 'fa' ? 'en' : 'fa'}
          onClick={() => setPrefs({ language: prefs.language === 'fa' ? 'en' : 'fa' })}
        >
          {prefs.language === 'fa' ? 'English' : 'فارسی'}
        </button>
      </header>
      {!view ? (
        <div className="public-waiting">
          <Icon name="display" size={70} />
          <h1>{t('منتظر گرداننده', 'Waiting for the moderator')}</h1>
          <p>
            {t(
              'نمای عمومی فقط هنگام باز بودن میز گرداننده در همین مرورگر به‌روز می‌شود.',
              'The public display updates while the moderator’s table is open in this browser.',
            )}
          </p>
          <p className="help-text">
            {t(
              'این صفحه را در تب دیگری از همین مرورگر یا روی نمایشگر متصل به همین دستگاه باز کن.',
              'Open this page in another tab of the same browser or on a screen connected to this device.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="public-title">
            <span className="eyebrow">{t('نمای بازیکنان', 'Player display')}</span>
            <h1>{view.name}</h1>
            {view.phaseName ? (
              <h2>{view.phaseName[prefs.language]}</h2>
            ) : view.lifecycle === 'setup' ? (
              <h2>{t('آماده‌سازی', 'Preparing')}</h2>
            ) : null}
          </div>
          {!connected && (
            <p className="notice notice-warn" role="status">
              {t(
                'ارتباط تازه‌ای دریافت نشده است؛ آخرین وضعیت عمومی نمایش داده می‌شود.',
                'No fresh connection is available. This is the last received public state.',
              )}
            </p>
          )}
          {view.timer && <Timer timer={view.timer} large />}
          {view.announcement && (
            <div className="public-announcement" aria-live="polite">
              {view.announcement}
            </div>
          )}
          {view.outcome && (
            <div className="result-banner">
              <Icon name="star" size={32} />
              <h2>{t('بازی به پایان رسید', 'Game completed')}</h2>
              <p>
                {view.outcome.kind === 'draw'
                  ? t('نتیجه مساوی', 'Draw')
                  : view.outcome.kind === 'cancelled'
                    ? t('بازی لغو شد', 'Game cancelled')
                    : view.outcome.kind === 'no-winner'
                      ? t('بدون برنده', 'No winner')
                      : t('نتیجه نهایی ثبت شد', 'The final result has been recorded')}
              </p>
              {winners.length > 0 && (
                <p>
                  {winners.map((winner, index) => (
                    <span key={index}>
                      <bdi>{winner}</bdi>
                      {index < winners.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
          {view.voting && (
            <section className="panel" aria-live="polite">
              <h2>{view.voting.publicLabel?.[prefs.language] || t('رای‌گیری', 'Voting')}</h2>
              <p>
                {t('نامزدها:', 'Candidates:')}{' '}
                {view.voting.candidateIds
                  .map((id) => view.players.find((player) => player.id === id)?.name)
                  .join('، ') || t('بدون نامزد', 'No candidates')}
              </p>
              <p>
                {t('دور', 'Round')} {n(view.voting.round)}:{' '}
                {view.voting.status === 'open'
                  ? view.lifecycle === 'active'
                    ? t('در حال دریافت رای', 'Voting is open')
                    : t('ثبت رای متوقف است', 'Voting is paused')
                  : t('شمارش نهایی', 'Final count')}
              </p>
              {view.voting.tally && (
                <>
                  {view.voting.tally.counts.map((entry) => (
                    <p key={entry.playerId}>
                      <bdi>{view.players.find((player) => player.id === entry.playerId)?.name}</bdi>:{' '}
                      {n(entry.votes)}
                    </p>
                  ))}
                  <p>
                    {t('ممتنع', 'Abstentions')}: {n(view.voting.tally.abstentions)}
                  </p>
                  <p>
                    {view.voting.tally.disposition === 'revote'
                      ? view.lifecycle === 'active'
                        ? t(
                            'رای‌گیری میان افراد مساوی تکرار می‌شود.',
                            'Voting repeats among the tied players.',
                          )
                        : t('تساوی ثبت شد؛ ثبت رای متوقف است.', 'A tie was recorded; voting is stopped.')
                      : view.voting.tally.selectedPlayerIds.length
                        ? t('انتخاب‌شده‌ها:', 'Selected players:') +
                          ' ' +
                          view.voting.tally.selectedPlayerIds
                            .map((id) => view.players.find((player) => player.id === id)?.name)
                            .join('، ')
                        : t('کسی انتخاب نشد.', 'No player was selected.')}
                  </p>
                </>
              )}
            </section>
          )}
          <div className="public-players">
            {view.players.map((player) => (
              <div key={player.id} className={`public-player status-${player.status}`}>
                <span className="seat-number">{n(player.seat)}</span>
                <strong dir="auto">{player.name}</strong>
                <span>
                  {player.status === 'alive'
                    ? t('در بازی', 'In play')
                    : player.status === 'eliminated'
                      ? t('حذف‌شده', 'Eliminated')
                      : t('غیرفعال', 'Inactive')}
                </span>
              </div>
            ))}
          </div>
          <footer className="public-footer">
            <span className={`status-dot ${connected ? '' : 'status-pending'}`} />
            {connected
              ? t('متصل به میز این مرورگر', 'Connected to this browser’s table')
              : t('آخرین وضعیت دریافت‌شده · ارتباط تازه نیست', 'Last received state · connection is stale')}
          </footer>
        </>
      )}
    </main>
  );
}
