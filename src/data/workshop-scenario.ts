import type { Predicate, RuleSource, ScenarioDefinition, TargetPolicy } from '../domain/types';

/** Original project teaching rules. This is not a researched or licensed scenario. */
export const WORKSHOP_RULEBOOK_PATH = 'docs/workshop-rules.md';

const sources: readonly RuleSource[] = Array.from({ length: 13 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return {
    id: `MW-${number}`,
    title: `کارگاه گردانندگی / Moderator Workshop 1.0.0 : MW-${number}`,
    url: null,
    locator: `${WORKSHOP_RULEBOOK_PATH}#mw-${number}`,
    accessedAt: null,
  };
});

const oneLivingOther: TargetPolicy = {
  min: 1,
  max: 1,
  unique: true,
  self: 'forbidden',
  statuses: ['alive'],
  teams: null,
  repeat: 'allowed',
  recheck: 'both',
  ruleRefs: ['MW-06'],
};

const completedPhase: Predicate = { op: 'phase-resolved', value: true };
const citizensRemain: Predicate = {
  op: 'count-players',
  teamId: 'citizens',
  status: 'alive',
  compare: 'gt',
  value: 0,
};
const mafiaRemain: Predicate = {
  op: 'count-players',
  teamId: 'mafia',
  status: 'alive',
  compare: 'gt',
  value: 0,
};
const noMafiaRemain: Predicate = {
  op: 'count-players',
  teamId: 'mafia',
  status: 'alive',
  compare: 'eq',
  value: 0,
};
const mayContinue: Predicate = {
  op: 'all',
  args: [
    completedPhase,
    mafiaRemain,
    {
      op: 'compare-team-counts',
      leftTeamId: 'mafia',
      rightTeamId: 'citizens',
      status: 'alive',
      compare: 'lt',
    },
  ],
};

/**
 * `assisted` is intentional: only the night phase has automatic resolution.
 * Day ballots require a reasoned manual ruling; win checks require a resolved
 * phase and an explicit manual checkpoint. Neither provenance nor DSL support
 * grants an official, balanced, research-validated, or whole-game-auto badge.
 */
export const workshopScenario: ScenarioDefinition = {
  schemaVersion: 1,
  engineContract: '1.0.0',
  id: 'moderator-workshop',
  familyId: 'project-workshop',
  version: '1.0.0',
  name: { fa: 'کارگاه گردانندگی', en: 'Moderator Workshop' },
  description: {
    fa: 'تمرین تألیفی پروژه: روز و رأی‌گیری دستی؛ شب با حل خودکارِ حمله سپس کاوش. برد پس از حل فاز و با تأیید گرداننده ثبت می‌شود. ترکیب‌ها پیشنهاد آموزشی‌اند و ادعای تعادل ندارند.',
    en: 'Original project exercise: manual day and ballot; automatic night resolution with attack before investigation. Check and confirm victory only after resolving the phase. Compositions are teaching suggestions, with no balance claim.',
  },
  requiredCapabilities: [
    'setup.v1',
    'allocation.v1',
    'phase-graph.v1',
    'manual-ruling.v1',
    'target-validation.v1',
    'predicate.v1',
    'phase-resolved.v1',
    'win-evaluation.v1',
    'vote-record.v1',
    'sequential-resolution.v1',
    'eliminate.v1',
    'observe.v1',
    'explicit-pass.v1',
  ],
  execution: 'assisted',
  teams: [
    { id: 'citizens', name: { fa: 'شهروندان', en: 'Citizens' }, symbol: 'shield' },
    { id: 'mafia', name: { fa: 'مافیا', en: 'Mafia' }, symbol: 'mask' },
  ],
  roles: [
    {
      id: 'attacker',
      name: { fa: 'مهاجم', en: 'Attacker' },
      description: {
        fa: 'عضو مافیا؛ هر شب یک زندهٔ دیگر را هدف می‌گیرد یا پاس می‌دهد. حمله پیش از کاوش اجرا می‌شود. هدف هم‌تیمی هم مجاز است؛ خودهدف‌گیری ممنوع است. این قواعد مخصوص کارگاه است.',
        en: 'Mafia member. Each night, target one other living player or pass. Attack resolves before investigation. Friendly fire is allowed; self-targeting is forbidden. These rules belong to the workshop.',
      },
      teamId: 'mafia',
      iconId: 'mask',
      minCopies: 1,
      maxCopies: 1,
      requiresRoleIds: [],
      excludesRoleIds: [],
      ruleRefs: ['MW-01', 'MW-02', 'MW-04'],
      abilities: [
        {
          id: 'mafia-kill',
          name: { fa: 'حملهٔ شب', en: 'Night attack' },
          description: {
            fa: 'یک بازیکن زندهٔ دیگر، از هر تیم، را حذف می‌کند. می‌توان بدون هدف پاس داد. زنده‌بودن عامل و اعتبار هدف در لحظهٔ اجرا دوباره بررسی می‌شود.',
            en: 'Eliminate one other living player from either team, or pass with no target. Recheck actor eligibility and the target when the action resolves.',
          },
          phaseIds: ['night'],
          targets: oneLivingOther,
          maxUses: null,
          consumeOn: 'success',
          effects: [{ kind: 'eliminate', target: 'selected' }],
          ruleRefs: ['MW-04', 'MW-05', 'MW-06', 'MW-07', 'MW-08'],
        },
      ],
    },
    {
      id: 'investigator',
      name: { fa: 'کاوشگر', en: 'Investigator' },
      description: {
        fa: 'عضو شهروندان؛ هر شب تیم یک زندهٔ دیگر را خصوصی می‌فهمد یا پاس می‌دهد. اگر حمله زودتر خودش یا هدفش را حذف کند، مشاهده‌ای ایجاد نمی‌شود.',
        en: 'Citizen-team member. Each night, privately learn one other living player’s team or pass. If the earlier attack eliminates the Investigator or their target, no observation is created.',
      },
      teamId: 'citizens',
      iconId: 'search',
      minCopies: 1,
      maxCopies: 1,
      requiresRoleIds: [],
      excludesRoleIds: [],
      ruleRefs: ['MW-01', 'MW-02', 'MW-04'],
      abilities: [
        {
          id: 'observe-team',
          name: { fa: 'کاوش تیم', en: 'Investigate team' },
          description: {
            fa: 'پس از حمله، تیم فعلی یک زندهٔ دیگر را ثبت می‌کند؛ نقش را نشان نمی‌دهد. نمایش پاسخ به کاوشگر نیازمند ذخیره و افشای خصوصیِ جداست.',
            en: 'After the attack, record one other living player’s current team, not their role. Save and separately disclose the private observation to its recipient.',
          },
          phaseIds: ['night'],
          targets: oneLivingOther,
          maxUses: null,
          consumeOn: 'success',
          effects: [{ kind: 'observe', observation: 'team', target: 'selected' }],
          ruleRefs: ['MW-04', 'MW-05', 'MW-06', 'MW-07', 'MW-08'],
        },
      ],
    },
    {
      id: 'citizen',
      name: { fa: 'شهروند ساده', en: 'Citizen' },
      description: {
        fa: 'عضو شهروندان؛ اکشن شب ندارد. تا وقتی زنده است در نوبت روز صحبت می‌کند و به یک زندهٔ دیگر رأی می‌دهد یا ممتنع می‌ماند.',
        en: 'Citizen-team member with no night action. While alive, speak on your day turn and vote for another living player or abstain.',
      },
      teamId: 'citizens',
      iconId: 'users',
      minCopies: 0,
      maxCopies: null,
      requiresRoleIds: [],
      excludesRoleIds: [],
      abilities: [],
      ruleRefs: ['MW-02', 'MW-03'],
    },
    {
      id: 'mafia',
      name: { fa: 'مافیای بی‌اکشن', en: 'Mafia Member' },
      description: {
        fa: 'عضو مافیا؛ اکشن شب ندارد و پس از حذف مهاجم حمله به او منتقل نمی‌شود. تا وقتی زنده است صحبت و رأی دارد. در این تمرین شناسایی خودکار هم‌تیمی‌ها وجود ندارد.',
        en: 'Mafia member with no night action; never inherits the eliminated Attacker’s ability. Speak and vote while alive. This exercise does not automatically identify teammates.',
      },
      teamId: 'mafia',
      iconId: 'mask',
      minCopies: 0,
      maxCopies: null,
      requiresRoleIds: [],
      excludesRoleIds: [],
      abilities: [],
      ruleRefs: ['MW-01', 'MW-02', 'MW-03'],
    },
  ],
  phases: [
    {
      id: 'day',
      name: { fa: 'روز؛ رأی و حکم دستی', en: 'Day; manual ballot and ruling' },
      kind: 'day',
      wakeOrder: [],
      collectionOrder: [],
      resolution: 'manual',
      effectOrder: [],
      transitions: [{ to: 'night', when: mayContinue, ruleRefs: ['MW-01', 'MW-03', 'MW-09'] }],
      requiresAnnouncement: true,
    },
    {
      id: 'night',
      name: { fa: 'شب؛ حمله سپس کاوش', en: 'Night; attack then investigation' },
      kind: 'night',
      wakeOrder: ['attacker', 'investigator'],
      collectionOrder: ['mafia-kill', 'observe-team'],
      resolution: 'sequential',
      effectOrder: ['mafia-kill', 'observe-team'],
      transitions: [{ to: 'day', when: mayContinue, ruleRefs: ['MW-01', 'MW-08', 'MW-09'] }],
      requiresAnnouncement: true,
    },
  ],
  initialPhaseId: 'day',
  presets: [
    {
      id: 'practice-4',
      name: { fa: 'تمرین ۴نفره؛ پیشنهاد آموزشی', en: '4-player teaching exercise' },
      playerCount: 4,
      roles: [
        { roleId: 'attacker', count: 1 },
        { roleId: 'investigator', count: 1 },
        { roleId: 'citizen', count: 2 },
      ],
    },
    {
      id: 'practice-7',
      name: { fa: 'تمرین ۷نفره؛ پیشنهاد آموزشی', en: '7-player teaching exercise' },
      playerCount: 7,
      roles: [
        { roleId: 'attacker', count: 1 },
        { roleId: 'investigator', count: 1 },
        { roleId: 'mafia', count: 1 },
        { roleId: 'citizen', count: 4 },
      ],
    },
    {
      id: 'practice-10',
      name: { fa: 'تمرین ۱۰نفره؛ پیشنهاد آموزشی', en: '10-player teaching exercise' },
      playerCount: 10,
      roles: [
        { roleId: 'attacker', count: 1 },
        { roleId: 'investigator', count: 1 },
        { roleId: 'mafia', count: 2 },
        { roleId: 'citizen', count: 6 },
      ],
    },
  ],
  winRules: [
    {
      id: 'citizens-win',
      when: { op: 'all', args: [completedPhase, citizensRemain, noMafiaRemain] },
      checkpoint: 'manual',
      winnerTeamIds: ['citizens'],
      priority: 100,
      allowShared: false,
      ruleRefs: ['MW-09', 'MW-10'],
    },
    {
      id: 'mafia-win',
      when: {
        op: 'all',
        args: [
          completedPhase,
          mafiaRemain,
          {
            op: 'compare-team-counts',
            leftTeamId: 'mafia',
            rightTeamId: 'citizens',
            status: 'alive',
            compare: 'gte',
          },
        ],
      },
      checkpoint: 'manual',
      winnerTeamIds: ['mafia'],
      priority: 50,
      allowShared: false,
      ruleRefs: ['MW-09', 'MW-10'],
    },
  ],
  provenance: {
    kind: 'project-reference',
    sources,
    unresolved: [],
    declaredRulesStatus: 'custom',
  },
};
