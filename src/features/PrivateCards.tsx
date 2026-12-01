import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '../app/AppProvider';
import { projectPrivateRole, projectPrivateObservation } from '../domain';
import type { GameState, PrivateRoleView, PrivateObservationView } from '../domain/types';
import { Button, Modal } from '../ui/components';
import { Icon } from '../ui/Icons';
import { RoleGlyph } from '../ui/RoleGlyph';
import { usePrefs } from '../ui/preferences';

export function PrivateCards({ game, onClose }: { game: GameState; onClose: () => void }) {
  const { command, saving } = useApp();
  const { t, n, prefs } = usePrefs();
  const [index, setIndex] = useState(0),
    [card, setCard] = useState<PrivateRoleView | null>(null);
  const generation = useRef(0),
    mounted = useRef(true);
  const seats = [...game.seats].sort((a, b) => a.number - b.number),
    seat = seats[index],
    player = game.players.find((p) => p.id === seat?.playerId);
  useEffect(() => {
    mounted.current = true;
    const conceal = () => {
      generation.current++;
      flushSync(() => setCard(null));
    };
    const visibility = () => {
      if (document.visibilityState !== 'visible') conceal();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', conceal);
    window.addEventListener('pagehide', conceal);
    window.addEventListener('pageshow', conceal);
    window.addEventListener('hashchange', conceal);
    return () => {
      mounted.current = false;
      generation.current++;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', conceal);
      window.removeEventListener('pagehide', conceal);
      window.removeEventListener('pageshow', conceal);
      window.removeEventListener('hashchange', conceal);
    };
  }, []);
  const reveal = async () => {
    if (!player || card) return;
    const expected = ++generation.current;
    const updated = await command(game, { type: 'record-role-disclosure', playerId: player.id });
    if (
      updated &&
      mounted.current &&
      expected === generation.current &&
      document.visibilityState === 'visible' &&
      document.hasFocus()
    )
      setCard(projectPrivateRole(updated, player.id));
  };
  const next = () => {
    generation.current++;
    setCard(null);
    setIndex((i) => (i + 1) % seats.length);
  };
  return (
    <Modal
      title={t('نمایش خصوصی کارت', 'Private role reveal')}
      onClose={() => {
        generation.current++;
        setCard(null);
        onClose();
      }}
    >
      <div className="private-card-flow">
        <div className="private-player">
          <span className="seat-number">{n(seat.number)}</span>
          <h3 dir="auto">{player?.name}</h3>
          <BadgeText>
            {n(index + 1)} / {n(seats.length)}
          </BadgeText>
        </div>
        {card ? (
          <div className="role-reveal">
            <div className="role-card-symbol">
              <RoleGlyph
                name={`${card.role?.name.fa || ''} ${card.role?.name.en || ''}`}
                iconId={card.role?.iconId}
                team={card.team?.en}
                versionKey={`${game.scenario.id}@${game.scenario.version}:${player?.roleId || ''}`}
                size={108}
              />
            </div>
            <span className="eyebrow">{card.team?.[prefs.language]}</span>
            <h2>{card.role?.name[prefs.language]}</h2>
            <p>{card.role?.description[prefs.language]}</p>
            {card.abilities.length > 0 && (
              <div className="role-abilities">
                {card.abilities.map((ability, i) => (
                  <div key={i}>
                    <strong>{ability.name[prefs.language]}</strong>
                    <p>{ability.description[prefs.language]}</p>
                  </div>
                ))}
              </div>
            )}
            <Button
              autoFocus
              icon="lock"
              onClick={() => {
                generation.current++;
                setCard(null);
              }}
            >
              {t('پنهان کردن کارت', 'Hide card')}
            </Button>
          </div>
        ) : (
          <div className="card-back">
            <Icon name="mask" size={66} />
            <h2>{t('کارت فقط برای توست', 'This card is for you')}</h2>
            <p>
              {t(
                'گوشی را به بازیکن بالا بده. بعد از خواندن، کارت را پنهان کن.',
                'Pass the device to the player above. Hide the card when you have finished reading.',
              )}
            </p>
            <Button icon="eye" onClick={() => void reveal()} disabled={saving || !player?.roleId}>
              {t('نمایش نقش من', 'Reveal my role')}
            </Button>
          </div>
        )}
        <Button variant="secondary" icon="users" onClick={next} disabled={saving}>
          {t('پنهان کردن و بازیکن بعدی', 'Hide & next player')}
        </Button>
        <p className="help-text">
          {t(
            'این پوشش جلوی نگاه اتفاقی را می‌گیرد. روی دستگاه مشترک، ابزارهای توسعه، اسکرین‌شات یا دسترسی مالک دستگاه را مسدود نمی‌کند.',
            'This screen reduces accidental exposure. It cannot block developer tools, screenshots or access by the device owner.',
          )}
        </p>
      </div>
    </Modal>
  );
}
function BadgeText({ children }: { children: React.ReactNode }) {
  return <span className="muted">{children}</span>;
}

export function PrivateObservation({
  game,
  observationId,
  onClose,
}: {
  game: GameState;
  observationId: string;
  onClose: () => void;
}) {
  const app = useApp();
  const { t, prefs } = usePrefs();
  const observation = game.observations.find((value) => value.id === observationId);
  const [view, setView] = useState<PrivateObservationView | null>(null),
    generation = useRef(0),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const hide = () => {
      generation.current++;
      flushSync(() => setView(null));
    };
    const visibility = () => {
      if (document.visibilityState !== 'visible') hide();
    };
    window.addEventListener('blur', hide);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', hide);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      mounted.current = false;
      generation.current++;
      window.removeEventListener('blur', hide);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', hide);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  const reveal = async () => {
    if (!observation) return;
    const token = ++generation.current;
    const updated = await app.command(game, { type: 'record-observation-disclosure', observationId });
    if (
      updated &&
      mounted.current &&
      token === generation.current &&
      document.visibilityState === 'visible' &&
      document.hasFocus()
    )
      setView(projectPrivateObservation(updated, observationId, observation.playerId));
  };
  const factText = view?.fact
    ? view.fact.kind === 'status'
      ? {
          alive: t('زنده', 'Alive'),
          eliminated: t('حذف‌شده', 'Eliminated'),
          inactive: t('غیرفعال', 'Inactive'),
        }[view.fact.status]
      : view.fact.label[prefs.language]
    : view?.text;
  return (
    <Modal title={t('پاسخ خصوصی توانایی', 'Private ability result')} onClose={onClose}>
      <div className="private-card-flow">
        {view ? (
          <div className="role-reveal">
            <Icon name="detective" size={62} />
            <h2>{view.playerName}</h2>
            <p>
              {t('درباره', 'About')}: <bdi>{view.subjectPlayerName}</bdi>
            </p>
            <strong className="observation-fact">{factText}</strong>
            <p className="help-text">
              {t(
                'این پاسخ مربوط به لحظه ثبت مشاهده است، نه وضعیت تازه هدف.',
                'This answer records the observation time, not the target’s current state.',
              )}
            </p>
            <Button
              autoFocus
              icon="lock"
              onClick={() => {
                generation.current++;
                setView(null);
              }}
            >
              {t('پنهان کردن پاسخ', 'Hide result')}
            </Button>
          </div>
        ) : (
          <div className="card-back">
            <Icon name="lock" size={52} />
            <h2>{game.players.find((player) => player.id === observation?.playerId)?.name}</h2>
            <p>{t('این پاسخ فقط برای بازیکن بالا است.', 'This result is only for the player above.')}</p>
            <Button disabled={app.saving || !observation} icon="eye" onClick={() => void reveal()}>
              {t('نمایش پاسخ من', 'Reveal my result')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function PrintCards({ game, onClose }: { game: GameState; onClose: () => void }) {
  const { t, prefs, n } = usePrefs();
  const [allowed, setAllowed] = useState(false),
    [printing, setPrinting] = useState(false);
  useEffect(() => {
    const after = () => {
      setPrinting(false);
      delete document.body.dataset.print;
    };
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('afterprint', after);
      delete document.body.dataset.print;
    };
  }, []);
  useEffect(() => {
    if (!printing) return;
    document.body.dataset.print = 'roles';
    const handle = setTimeout(() => window.print(), 100);
    return () => clearTimeout(handle);
  }, [printing]);
  return (
    <>
      <Modal title={t('چاپ محرمانه کارت‌ها', 'Print private role cards')} onClose={onClose}>
        <p>
          {t(
            'خروجی چاپ شامل نقش تمام بازیکنان است. فقط آن را در اختیار گرداننده قرار بده. فایل PDF تولیدشده خارج از حفاظت این برنامه است.',
            'The printout contains every player’s role. Keep it with the moderator. A saved PDF is outside this app’s protection.',
          )}
        </p>
        <label className="check-field">
          <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} />
          {t('از محرمانه بودن تمام کارت‌ها آگاهم.', 'I understand that every card is confidential.')}
        </label>
        <Button disabled={!allowed} icon="file" onClick={() => setPrinting(true)}>
          {t('باز کردن چاپ', 'Open print dialog')}
        </Button>
      </Modal>
      {printing && (
        <div className="print-deck">
          {game.seats.map((seat) => {
            const view = projectPrivateRole(game, seat.playerId)!;
            return (
              <article className="print-role" key={seat.playerId}>
                <span>
                  {t('صندلی', 'Seat')} {n(seat.number)}
                </span>
                <h3 dir="auto">{view.playerName}</h3>
                <RoleGlyph
                  name={`${view.role?.name.fa || ''} ${view.role?.name.en || ''}`}
                  iconId={view.role?.iconId}
                  team={view.team?.en}
                  versionKey={`${game.scenario.id}@${game.scenario.version}:${game.players.find((player) => player.id === seat.playerId)?.roleId || ''}`}
                  size={64}
                />
                <h2>{view.role?.name[prefs.language]}</h2>
                <strong>{view.team?.[prefs.language]}</strong>
                <p>{view.role?.description[prefs.language]}</p>
                {view.abilities.map((a, i) => (
                  <p key={i}>
                    <b>{a.name[prefs.language]}</b> {a.description[prefs.language]}
                  </p>
                ))}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
