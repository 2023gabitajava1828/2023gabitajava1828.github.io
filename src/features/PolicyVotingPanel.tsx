import { useState } from 'react';
import { useApp } from '../app/AppProvider';
import { votingEligibleCandidateIds, votingEligibleVoterIds } from '../domain';
import type { GameState } from '../domain';
import { Badge, Button, Field } from '../ui/components';
import { usePrefs } from '../ui/preferences';

export function PolicyVotingPanel({ game }: { game: GameState }) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  const phase = game.scenario.phases.find((entry) => entry.id === game.phase?.phaseId)!;
  const policy = phase.voting!;
  const voting = game.voting?.phaseInstanceId === game.phase?.id ? game.voting : undefined;
  const active = game.lifecycle === 'active' && !game.phase?.resolved;
  const nextId = voting
    ? voting.closedAt === null
      ? voting.stageId
      : voting.result?.nextStageId
    : policy.stages[0].id;
  const stage =
    policy.stages.find((entry) => entry.id === (!active && voting ? voting.stageId : nextId)) ||
    policy.stages.find((entry) => entry.id === voting?.stageId) ||
    policy.stages[0];
  const eligibleCandidates = votingEligibleCandidateIds(game, stage);
  const [selected, setSelected] = useState<string[]>(() => [...eligibleCandidates]);
  const open = !!voting && voting.closedAt === null;
  const revote = voting?.result?.disposition === 'revote';
  const inherited = revote
    ? voting.result!.tiedPlayerIds
    : stage.candidateSource === 'previous-selected'
      ? voting?.result?.selectedPlayerIds
      : undefined;
  const candidateIds = (inherited || selected).filter((id) => eligibleCandidates.includes(id));
  const voters =
    open && stage.eligibilityMoment === 'opening'
      ? voting.eligibleVoterIds
      : votingEligibleVoterIds(game, stage);
  const ballots = game.votes.filter((vote) => vote.ballotId === voting?.id);
  const visibleVoters = [...new Set([...voters, ...ballots.map((vote) => vote.voterId)])];
  const targets = open
    ? stage.eligibilityMoment === 'opening'
      ? voting.candidateIds
      : voting.candidateIds.filter((id) => eligibleCandidates.includes(id))
    : candidateIds;
  const name = (id: string) => game.players.find((player) => player.id === id)?.name || id;
  return (
    <div className="stack">
      <section className="panel">
        <h2>{stage.publicLabel?.[prefs.language] || t('مرحله رای‌گیری', 'Voting stage')}</h2>
        <p>
          {t('دور', 'Round')}{' '}
          {n(open || !active || !nextId ? voting?.round || 1 : revote ? voting.round + 1 : 1)}{' '}
          <Badge>
            {stage.visibility === 'public'
              ? t('نامزدها و نتیجه عمومی', 'Public candidates and result')
              : t('فقط گرداننده', 'Moderator only')}
          </Badge>
        </p>
        <p className="help-text">
          {t(
            'رای هر نفر در تاریخچه خصوصی می‌ماند. نتیجه طبق حدنصاب و قواعد همین نسخه با بستن رای‌گیری ثبت می‌شود.',
            'Each person’s ballot stays private. Closing voting records the result under this version’s threshold and rules.',
          )}
        </p>
        <details>
          <summary>{t('قواعد شمارش این مرحله', 'Counting rules for this stage')}</summary>
          <p>
            {t('مخرج', 'Denominator')}:{' '}
            {
              {
                'eligible-voters': t('همه واجدان حق رای', 'All eligible voters'),
                'cast-ballots': t('رای‌های ثبت‌شده با امتناع', 'Recorded ballots including abstentions'),
                'non-abstaining': t('رای‌های غیرممتنع', 'Non-abstaining ballots'),
              }[stage.denominator]
            }
          </p>
          <p>
            {t('حداقل رای هر نامزد', 'Minimum votes per candidate')}: {n(stage.threshold.minimumVotes)};{' '}
            {stage.threshold.comparison === 'gt' ? t('بیشتر از', 'greater than') : t('حداقل', 'at least')}{' '}
            {n(stage.threshold.numerator)} / {n(stage.threshold.denominator)}
          </p>
          <p>
            {stage.selfVote
              ? t('خودرای مجاز است.', 'Self-voting is allowed.')
              : t('خودرای مجاز نیست.', 'Self-voting is not allowed.')}{' '}
            {stage.abstention
              ? t('امتناع مجاز است.', 'Abstention is allowed.')
              : t('امتناع مجاز نیست.', 'Abstention is not allowed.')}
          </p>
          <p>
            {stage.completeness === 'all-eligible'
              ? t('رای همه واجدان لازم است.', 'Every eligible voter must have a ballot.')
              : t('رای‌های ثبت‌شده کافی‌اند.', 'Only recorded ballots are required.')}{' '}
            {t('حداقل برگه رای', 'Minimum ballots')}: {n(stage.minimumBallots)}
          </p>
        </details>
        {!open && active && nextId && (
          <>
            <fieldset disabled={app.saving || !!inherited}>
              <legend>{t('نامزدها', 'Candidates')}</legend>
              <div className="checks-grid">
                {eligibleCandidates.map((id) => (
                  <label className="check-field" key={id}>
                    <input
                      type="checkbox"
                      checked={candidateIds.includes(id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked ? [...current, id] : current.filter((value) => value !== id),
                        )
                      }
                    />
                    <bdi>{name(id)}</bdi>
                  </label>
                ))}
              </div>
            </fieldset>
            {inherited && (
              <p>
                {t('نامزدها از نتیجه مرحله قبل گرفته شده‌اند.', 'Candidates come from the preceding result.')}
              </p>
            )}
            <Button
              disabled={app.saving || !candidateIds.length}
              onClick={() => void app.command(game, { type: 'open-vote', stageId: stage.id, candidateIds })}
            >
              {revote ? t('شروع دور تکراری', 'Open the revote') : t('باز کردن رای‌گیری', 'Open voting')}
            </Button>
          </>
        )}
        {open && (
          <>
            <p role="status">
              {n(ballots.length)} / {n(voters.length)} {t('رای ثبت شده', 'ballots recorded')}
              {!active ? t('؛ ثبت رای متوقف است.', '; voting is paused or finished.') : ''}
            </p>
            <div className="voting-list">
              {visibleVoters.map((id) => {
                const vote = ballots.find((entry) => entry.voterId === id);
                const value = vote
                  ? vote.targetId === null
                    ? 'abstain'
                    : `player:${vote.targetId}`
                  : 'unrecorded';
                return (
                  <div className="vote-row" key={id}>
                    <bdi>{name(id)}</bdi>
                    <select
                      aria-label={`${t('رای', 'Vote')}: ${name(id)}`}
                      disabled={!active || app.saving || !voters.includes(id)}
                      value={value}
                      onChange={(event) => {
                        if (event.target.value !== 'unrecorded')
                          void app.command(game, {
                            type: 'record-vote',
                            voterId: id,
                            targetId: event.target.value === 'abstain' ? null : event.target.value.slice(7),
                          });
                      }}
                    >
                      <option value="unrecorded">{t('ثبت نشده', 'Not recorded')}</option>
                      {stage.abstention && <option value="abstain">{t('ممتنع', 'Abstain')}</option>}
                      {vote?.targetId && !targets.includes(vote.targetId) && (
                        <option value={`player:${vote.targetId}`} disabled>
                          {name(vote.targetId)} ({t('نیاز به اصلاح', 'review required')})
                        </option>
                      )}
                      {targets.map((target) => (
                        <option
                          key={target}
                          value={`player:${target}`}
                          disabled={!stage.selfVote && target === id}
                        >
                          {name(target)}
                        </option>
                      ))}
                    </select>
                    {vote && (
                      <Button
                        variant="ghost"
                        disabled={!active || app.saving}
                        onClick={() => void app.command(game, { type: 'remove-vote', voterId: id })}
                      >
                        {t('برداشتن رای', 'Remove ballot')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
            <Button
              disabled={!active || app.saving}
              onClick={() => void app.command(game, { type: 'close-vote' })}
            >
              {t('بستن و شمارش نهایی', 'Close and count voting')}
            </Button>
          </>
        )}
      </section>
      {voting?.result && (
        <section className="panel" aria-live="polite">
          <h2>{t('نتیجه شمارش', 'Count result')}</h2>
          {voting.result.counts.map((entry) => (
            <p key={entry.playerId}>
              <bdi>{name(entry.playerId)}</bdi>: {n(entry.votes)}
            </p>
          ))}
          <p>
            {t('ممتنع', 'Abstentions')}: {n(voting.result.abstentions)}
          </p>
          <p>
            {voting.result.disposition === 'revote'
              ? active
                ? t('تساوی؛ رای‌گیری تکرار می‌شود.', 'Tie; voting will repeat.')
                : t('تساوی ثبت شد؛ ثبت رای متوقف است.', 'A tie was recorded; voting is stopped.')
              : voting.result.selectedPlayerIds.length
                ? t('انتخاب‌شده‌ها:', 'Selected players:') +
                  ' ' +
                  voting.result.selectedPlayerIds.map(name).join('، ')
                : t('کسی انتخاب نشد.', 'No player was selected.')}
          </p>
        </section>
      )}
    </div>
  );
}
