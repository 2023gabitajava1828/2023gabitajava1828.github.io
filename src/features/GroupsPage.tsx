import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, type PlayerGroup } from '../app/AppProvider';
import { useDraft } from '../app/useDraft';
import { newId } from '../app/utilities';
import { APP_RECORD_LIMITS } from '../app/validation';
import type { StoredDocument } from '../storage/types';
import { Badge, Button, Confirm, Empty, Field, Modal, PageTitle } from '../ui/components';
import { Icon } from '../ui/Icons';
import { usePrefs } from '../ui/preferences';
import { projectScenarios } from './catalog/builtins';
import { manualScenario } from '../data/manual-scenario';

type GroupSelection = { kind: 'closed' | 'new' | 'existing'; id: string | null };
interface GroupFormDraft {
  value: PlayerGroup;
  revision: number | null;
  base: PlayerGroup | null;
}
const validId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= APP_RECORD_LIMITS.id &&
  /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(value);
const validText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && [...value].length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
function validGroupDraftValue(value: unknown): value is PlayerGroup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const group = value as PlayerGroup;
  return (
    validId(group.id) &&
    validText(group.name, APP_RECORD_LIMITS.groupName) &&
    Array.isArray(group.players) &&
    group.players.length <= APP_RECORD_LIMITS.players &&
    group.players.every(
      (player) =>
        !!player &&
        typeof player === 'object' &&
        validId(player.id) &&
        validText(player.name, APP_RECORD_LIMITS.playerName),
    ) &&
    new Set(group.players.map((p) => p.id)).size === group.players.length
  );
}
function validForm(value: unknown): value is GroupFormDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const form = value as GroupFormDraft;
  return (
    validGroupDraftValue(form.value) &&
    (form.revision === null || (Number.isSafeInteger(form.revision) && form.revision > 0)) &&
    (form.base === null || (validGroupDraftValue(form.base) && form.base.id === form.value.id)) &&
    (form.revision === null ? form.base === null : form.base !== null)
  );
}
const validSelection = (value: unknown): value is GroupSelection =>
  !!value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  (['new', 'closed'].includes((value as GroupSelection).kind)
    ? (value as GroupSelection).id === null
    : (value as GroupSelection).kind === 'existing' && validId((value as GroupSelection).id));
const sameGroup = (left: PlayerGroup, right: PlayerGroup) =>
  left.id === right.id &&
  left.name === right.name &&
  left.players.length === right.players.length &&
  left.players.every((p, i) => p.id === right.players[i].id && p.name === right.players[i].name);

function GroupEditor({
  selection,
  source,
  onClose,
}: {
  selection: GroupSelection;
  source: StoredDocument<PlayerGroup> | undefined;
  onClose: () => void;
}) {
  const app = useApp();
  const { t, n } = usePrefs();
  const fresh = (): GroupFormDraft => ({
    value: { id: newId('group'), name: t('گروه جدید', 'New group'), players: [] },
    revision: null,
    base: null,
  });
  const fromSource = (record: StoredDocument<PlayerGroup>): GroupFormDraft => ({
    value: structuredClone(record.value),
    revision: record.revision,
    base: structuredClone(record.value),
  });
  const draft = useDraft<GroupFormDraft>(
    selection.kind === 'new' ? 'draft.group.new' : `draft.group.existing.${selection.id}`,
    () =>
      source
        ? fromSource(source)
        : selection.kind === 'new'
          ? fresh()
          : { value: { id: selection.id!, name: '', players: [] }, revision: null, base: null },
    validForm,
  );
  const [busy, setBusy] = useState(false),
    [recoveredName, setRecoveredName] = useState<string | null>(null);
  const scope = useMemo(() => ({ store: app.store, session: app.session }), [app.store, app.session]);
  const current = useRef(scope),
    mounted = useRef(true),
    inFlight = useRef(false);
  current.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isCurrent = () => mounted.current && current.current === scope;
  const d = draft.value,
    collision = selection.kind === 'new' ? app.groups.find((group) => group.id === d.value.id) : undefined;
  const stale = selection.kind === 'existing' && (!source || source.revision !== d.revision);
  useEffect(() => {
    if (!draft.ready || draft.pending || draft.conflict || inFlight.current) return;
    if (selection.kind === 'new' && collision && sameGroup(collision.value, d.value)) {
      // Final Save succeeded before a crash, but resetting the new draft did not.
      setRecoveredName(collision.value.name);
      draft.update(fresh());
    } else if (
      selection.kind === 'existing' &&
      source &&
      source.revision !== d.revision &&
      (sameGroup(source.value, d.value) ||
        (d.base && sameGroup(d.value, d.base)) ||
        (d.revision === null && d.base === null && d.value.players.length === 0 && d.value.name === ''))
    ) {
      // A clean saved draft follows the stored record; dirty text retains its CAS base.
      draft.update(fromSource(source));
    }
  }, [draft.ready, draft.pending, draft.conflict, d, source, collision, selection.kind]);
  const change = (value: PlayerGroup) => {
    if (!inFlight.current) draft.update({ ...d, value });
  };
  const close = async () => {
    if (inFlight.current) return;
    if (draft.conflict) {
      onClose();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      if ((await draft.flush()) && isCurrent()) onClose();
    } finally {
      inFlight.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  const save = async () => {
    if (inFlight.current || !draft.ready || draft.conflict || stale || collision) return;
    inFlight.current = true;
    setBusy(true);
    let committed = false;
    const candidate = structuredClone(d.value),
      expected = d.revision;
    try {
      if (!(await draft.flush()) || !isCurrent()) return;
      committed = await app.saveDocument('groups', candidate.id, candidate, expected);
      if (!committed || !isCurrent()) return;
      draft.update(
        selection.kind === 'new'
          ? fresh()
          : { value: candidate, revision: (expected ?? 0) + 1, base: structuredClone(candidate) },
      );
      const settled = await draft.flush();
      if (!isCurrent()) return;
      if (!settled) {
        app.notify(
          'گروه ذخیره شد، اما ذخیره پیش‌نویس بعدی کامل نشد. برای جلوگیری از ثبت تکراری، پیش‌نویس را بررسی کن.',
          'The group was saved, but the next draft could not be settled. Review the draft before creating another group.',
          'warn',
        );
        return;
      }
      app.notify('گروه ذخیره شد.', 'Group saved.');
      onClose();
    } catch (error) {
      if (isCurrent()) {
        if (committed)
          app.notify(
            'گروه ذخیره شد؛ تکمیل پیش‌نویس بعدی خطا داشت.',
            'The group was saved; settling the next draft failed.',
            'warn',
          );
        else app.report(error);
      }
    } finally {
      inFlight.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  const validFinal =
    d.value.name.trim().length > 0 &&
    d.value.players.length > 0 &&
    d.value.players.every((player) => player.name.trim().length > 0);
  return (
    <Modal
      title={selection.kind === 'new' ? t('گروه جدید', 'New group') : t('ویرایش گروه', 'Edit group')}
      wide
      onClose={() => void close()}
    >
      <p role="status">
        <Badge tone={draft.conflict ? 'danger' : draft.pending || busy ? 'warn' : 'neutral'}>
          {draft.conflict
            ? t('ذخیره پیش‌نویس متوقف شد', 'Draft saving stopped')
            : !draft.ready
              ? t('بازیابی پیش‌نویس…', 'Restoring draft…')
              : busy
                ? t('در حال ذخیره…', 'Saving…')
                : draft.pending
                  ? t('ذخیره پیش‌نویس…', 'Saving draft…')
                  : t('پیش‌نویس آماده', 'Draft ready')}
        </Badge>
      </p>
      {recoveredName && (
        <p role="status">
          {t(
            'این گروه قبلا ذخیره شده بود. اکنون می‌توانی گروه جدیدی بسازی:',
            'This group was already saved. You can now create a new group:',
          )}{' '}
          <bdi>{recoveredName}</bdi>
        </p>
      )}
      {draft.conflict && (
        <p role="alert">
          {t(
            'پیش‌نویس قابل نوشتن نیست. متن فعلی را نگه دار و وضعیت تازه را دوباره باز کن؛ بازنویسی خودکار انجام نمی‌شود.',
            'The draft cannot be written. Preserve the current text and reopen the latest state; no automatic overwrite occurs.',
          )}
        </p>
      )}
      {stale && draft.ready && (
        <div className="info-callout">
          <p>
            {source
              ? t(
                  'گروه ذخیره‌شده نسبت به مبنای این پیش‌نویس تغییر کرده است. متن شما حفظ می‌شود؛ برای ویرایش دوباره، نسخه ذخیره‌شده را آگاهانه انتخاب کن.',
                  'The stored group changed since this draft began. Your text is retained; explicitly choose the stored version to restart editing.',
                )
              : t(
                  'گروه مبنای این ویرایش دیگر در فهرست نیست. این پیش‌نویس روی گروه دیگری نوشته نمی‌شود.',
                  'The original group is no longer in the list. This draft will not overwrite another group.',
                )}
          </p>
          {source && (
            <Button
              variant="secondary"
              disabled={busy || draft.conflict}
              onClick={() => draft.update(fromSource(source))}
            >
              {t('جایگزینی پیش‌نویس با نسخه ذخیره‌شده', 'Replace draft with stored version')}
            </Button>
          )}
        </div>
      )}
      {collision && draft.ready && (
        <div className="info-callout">
          <p>
            {t(
              'نسخه‌ای از این گروه قبلا ذخیره شده است. برای نگه داشتن تغییرات فعلی، آن را به عنوان گروه جدید ذخیره کن.',
              'A version of this group is already saved. Keep your current changes by saving them as a new group.',
            )}
          </p>
          <Button
            variant="secondary"
            disabled={busy || draft.conflict}
            onClick={() =>
              draft.update({ value: { ...d.value, id: newId('group') }, revision: null, base: null })
            }
          >
            {t('ادامه به عنوان گروه جدید', 'Continue as a new group')}
          </Button>
        </div>
      )}
      <fieldset
        className="setup-fieldset"
        disabled={!draft.ready || draft.conflict || busy || app.saving}
        aria-busy={busy}
      >
        <Field label={t('نام گروه', 'Group name')}>
          <input
            value={d.value.name}
            placeholder={t('مثلا: جمع جمعه‌شب‌ها', 'e.g. Friday night group')}
            maxLength={APP_RECORD_LIMITS.groupName}
            onChange={(e) => change({ ...d.value, name: e.target.value })}
          />
        </Field>
        <div className="players-editor">
          {d.value.players.map((player, index) => (
            <div className="player-input" key={player.id}>
              <span className="seat-number">{n(index + 1)}</span>
              <input
                dir="auto"
                value={player.name}
                placeholder={t('نام یا لقب بازیکن', 'Player name or nickname')}
                maxLength={APP_RECORD_LIMITS.playerName}
                aria-label={`${t('بازیکن', 'Player')} ${index + 1}`}
                onChange={(e) =>
                  change({
                    ...d.value,
                    players: d.value.players.map((p) =>
                      p.id === player.id ? { ...p, name: e.target.value } : p,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`${t('حذف', 'Remove')}: ${player.name}`}
                onClick={() =>
                  change({ ...d.value, players: d.value.players.filter((p) => p.id !== player.id) })
                }
              >
                <Icon name="close" size={18} />
              </button>
            </div>
          ))}
        </div>
        <div className="actions">
          <Button
            type="button"
            variant="secondary"
            icon="plus"
            disabled={d.value.players.length >= APP_RECORD_LIMITS.players}
            onClick={() =>
              change({ ...d.value, players: [...d.value.players, { id: newId('player'), name: '' }] })
            }
          >
            {t('افزودن بازیکن', 'Add player')}
          </Button>
          <Button type="button" disabled={!validFinal || stale || !!collision} onClick={() => void save()}>
            {t('ذخیره گروه', 'Save group')}
          </Button>
        </div>
      </fieldset>
      <p className="help-text">
        {t(
          'با باز کردن دوباره صفحه، پیش‌نویس ذخیره‌شده برمی‌گردد. ذخیره گروه، نام‌ها و نقش‌های بازی‌های قبلی را تغییر نمی‌دهد. بازیکنان هم‌نام نیز جدا ثبت می‌شوند.',
          'Reopening the page restores your saved draft. Saving a group does not change names or roles in existing games. Players with the same name remain separate.',
        )}
      </p>
    </Modal>
  );
}

export function GroupsPage({ navigate }: { navigate: (path: string) => void }) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  const scenarios = [manualScenario, ...projectScenarios, ...app.scenarios.map((record) => record.value)];
  const scenarioName = (id: string, version: string) => {
    const scenario = scenarios.find((item) => item.id === id && item.version === version);
    return scenario
      ? scenario.name[prefs.language] || scenario.name.fa || scenario.name.en
      : t('سناریوی ذخیره‌شده', 'Saved scenario');
  };
  const editor = useDraft<GroupSelection>(
    'draft.group.selection',
    () => ({ kind: 'closed', id: null }),
    validSelection,
  );
  const [deleting, setDeleting] = useState<{ id: string; revision: number } | null>(null);
  const scope = useMemo(() => ({ store: app.store, session: app.session }), [app.store, app.session]);
  const current = useRef(scope);
  current.current = scope;
  useEffect(() => {
    setDeleting(null);
  }, [scope]);
  const select = (selection: GroupSelection) => {
    if (editor.ready && !editor.conflict) {
      editor.update(selection);
      void editor.flush();
    }
  };
  const fresh = () => select({ kind: 'new', id: null });
  const source =
    editor.value.kind === 'existing' ? app.groups.find((group) => group.id === editor.value.id) : undefined;
  const actionsDisabled = !editor.ready || editor.conflict || !app.session || app.saving;
  return (
    <>
      <PageTitle
        title={t('گروه‌ها و ترکیب‌های من', 'Groups & favorite compositions')}
        description={t(
          'نام دوستانت را ذخیره کن تا برای بازی بعدی آماده باشند.',
          'Save your friends’ names so they are ready for your next game.',
        )}
        actions={
          <Button icon="plus" disabled={actionsDisabled} onClick={fresh}>
            {t('گروه جدید', 'New group')}
          </Button>
        }
      />
      {editor.conflict && (
        <p role="alert">
          {t(
            'انتخاب پیش‌نویس با تعارض روبه‌رو شد؛ پیش از ویرایش، صفحه را دوباره باز کن.',
            'The draft selection has a conflict; reopen the page before editing.',
          )}
        </p>
      )}
      {app.groups.length ? (
        <div className="game-grid">
          {app.groups.map((group) => (
            <article className="panel group-card" key={group.id}>
              <div className="section-heading">
                <span className="catalog-emblem">
                  <Icon name="users" size={26} />
                </span>
                <Badge>
                  {n(group.value.players.length)} {t('نفر', 'players')}
                </Badge>
              </div>
              <h2>{group.value.name}</h2>
              <div className="member-chips">
                {group.value.players.slice(0, 8).map((player) => (
                  <span key={player.id} dir="auto">
                    {player.name}
                  </span>
                ))}
                {group.value.players.length > 8 && <span>+{n(group.value.players.length - 8)}</span>}
              </div>
              <div className="actions">
                <Button
                  variant="secondary"
                  icon="edit"
                  disabled={actionsDisabled}
                  onClick={() => select({ kind: 'existing', id: group.id })}
                >
                  {t('ویرایش', 'Edit')}
                </Button>
                <Button variant="ghost" icon="trash" disabled={app.saving} onClick={() => setDeleting(group)}>
                  {t('حذف', 'Delete')}
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          icon="users"
          title={t('جمع دوستانت را ثبت کن', 'Save your player group')}
          action={
            <Button icon="plus" disabled={actionsDisabled} onClick={fresh}>
              {t('ساخت گروه', 'Create group')}
            </Button>
          }
        >
          {t(
            'وقتی بازی جدید می‌سازی، این فهرست برای انتخاب آماده است.',
            'This list will be available when you create a new game.',
          )}
        </Empty>
      )}
      <PageTitle
        level={2}
        title={t('ترکیب‌های محبوب', 'Favorite compositions')}
        description={t(
          'ترکیب از صفحه ساخت بازی ذخیره می‌شود و به همان نسخه سناریو متصل می‌ماند.',
          'Save compositions from game setup. Each stays linked to its exact scenario version.',
        )}
      />
      {app.presets.length ? (
        <div className="game-grid">
          {app.presets.map((preset) => (
            <article className="panel" key={preset.id}>
              <div className="section-heading">
                <Icon name="cards" />
                <h2>{preset.value.name}</h2>
              </div>
              <p>
                {n(preset.value.playerCount)} {t('بازیکن', 'players')} ·{' '}
                <bdi>{scenarioName(preset.value.scenarioId, preset.value.scenarioVersion)}</bdi>
              </p>
              <details>
                <summary>{t('نسخه سناریو', 'Scenario version')}</summary>
                <p>
                  <bdi>
                    {preset.value.scenarioId} · {preset.value.scenarioVersion}
                  </bdi>
                </p>
              </details>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => navigate(`/new?favorite=${encodeURIComponent(preset.id)}`)}
                >
                  {t('استفاده و ویرایش ترکیب', 'Use or edit composition')}
                </Button>
                <Button
                  variant="ghost"
                  icon="trash"
                  disabled={app.saving}
                  onClick={() => {
                    if (window.confirm(t('این ترکیب محبوب حذف شود؟', 'Delete this favorite composition?')))
                      void app.deleteDocument('presets', preset.id, preset.revision);
                  }}
                >
                  {t('حذف', 'Delete')}
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel">
          <p className="muted">
            {t('هنوز ترکیب محبوبی ذخیره نشده است.', 'No favorite composition has been saved yet.')}
          </p>
          <Button variant="secondary" onClick={() => navigate('/new')}>
            {t('آماده کردن یک ترکیب', 'Prepare a composition')}
          </Button>
        </div>
      )}
      {editor.ready && !editor.conflict && editor.value.kind !== 'closed' && app.session && (
        <GroupEditor
          key={`${editor.value.kind}:${editor.value.id ?? ''}`}
          selection={editor.value}
          source={source}
          onClose={() => {
            if (current.current === scope) select({ kind: 'closed', id: null });
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={t('حذف گروه؟', 'Delete group?')}
          description={t(
            'فهرست گروه حذف می‌شود. بازی‌های قبلی و پیش‌نویس ویرایش حفظ می‌شوند.',
            'The group list will be deleted. Existing games and its editor draft are preserved.',
          )}
          busy={app.saving}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            void app.deleteDocument('groups', deleting.id, deleting.revision).then(() => {
              if (current.current === scope) setDeleting(null);
            })
          }
        />
      )}
    </>
  );
}
