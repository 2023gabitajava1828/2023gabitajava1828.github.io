/** Build-time reconciliation of reviewed research. This is not the executable
 * scenario import format and never changes a record's automation support. */
export function applyResearchUpdates(input, updates) {
  const catalog = structuredClone(input);
  catalog.questions = [];
  catalog.researchSearchLog = [];
  catalog.scenarioAliases = {};
  const questionIds = new Set();
  const sourceIds = new Set(catalog.sources.map((source) => source.id));
  for (const update of updates) {
    if (update.format !== 'mafia-research-update' || update.version !== 1)
      throw new Error('Unsupported research update');
    for (const source of update.sources ?? []) {
      if (!source.id || sourceIds.has(source.id)) throw new Error(`Duplicate source: ${source.id}`);
      for (const key of [
        'id',
        'title',
        'publisher',
        'url',
        'sourceDate',
        'accessedAt',
        'access',
        'relationship',
        'limits',
      ])
        if (typeof source[key] !== 'string') throw new Error(`Invalid source ${source.id}: ${key}`);
      sourceIds.add(source.id);
      catalog.sources.push(source);
    }
  }
  for (const update of updates) {
    for (const [kind, count] of [
      ['scenarios', 20],
      ['roles', 10],
    ]) {
      const patches = update[kind === 'scenarios' ? 'scenarioPatches' : 'rolePatches'] ?? [];
      for (const patch of patches) {
        const target = catalog[kind].find((record) => record.id === patch.id);
        if (!target) throw new Error(`Unknown ${kind} record: ${patch.id}`);
        for (const key of Object.keys(patch))
          if (
            ![
              'id',
              'fields',
              'sourceIds',
              'description',
              'name',
              'english',
              'creator',
              'url',
              'recordType',
            ].includes(key)
          )
            throw new Error(`Forbidden research patch key: ${key}`);
        if (
          !Array.isArray(patch.sourceIds) ||
          !patch.sourceIds.length ||
          patch.sourceIds.some((id) => !sourceIds.has(id))
        )
          throw new Error(`Missing or unresolved patch source: ${patch.id}`);
        for (const [index, value] of Object.entries(patch.fields ?? {})) {
          if (!/^\d+$/.test(index) || Number(index) >= count || typeof value !== 'string' || !value.trim())
            throw new Error(`Invalid research field ${patch.id}:${index}`);
          target.fields[Number(index)] = value;
        }
        for (const key of ['description', 'name', 'english', 'creator', 'url', 'recordType']) {
          if (patch[key] === undefined) continue;
          if (!(key in target) || typeof patch[key] !== 'string')
            throw new Error(`Invalid patch property: ${key}`);
          target[key] = patch[key];
        }
        target.sourceIds = [...new Set(patch.sourceIds)];
      }
    }
    for (const question of update.questions ?? []) {
      if (!question.id || questionIds.has(question.id)) throw new Error(`Duplicate question: ${question.id}`);
      if (!catalog.scenarios.some((scenario) => scenario.id === question.scenarioId))
        throw new Error(`Unknown question scenario: ${question.id}`);
      if (!['resolved', 'open', 'conflicting', 'requires-edition'].includes(question.status))
        throw new Error(`Invalid question status: ${question.id}`);
      if (!['P0', 'P1', 'P2'].includes(question.priority) || !question.questionFa || !question.neededEvidence)
        throw new Error(`Incomplete question: ${question.id}`);
      if (!Array.isArray(question.sourceIds) || question.sourceIds.some((id) => !sourceIds.has(id)))
        throw new Error(`Unresolved question source: ${question.id}`);
      questionIds.add(question.id);
      catalog.questions.push(question);
    }
    catalog.researchSearchLog.push(...(update.searchLog ?? []));
  }
  for (const update of updates) {
    for (const retirement of update.retireScenarios ?? []) {
      const { id, replacementId, sourceId } = retirement;
      if (
        !sourceIds.has(sourceId) ||
        id === replacementId ||
        !catalog.scenarios.some((scenario) => scenario.id === id) ||
        !catalog.scenarios.some((scenario) => scenario.id === replacementId)
      )
        throw new Error(`Invalid scenario retirement: ${id}`);
      if (catalog.roles.some((role) => role.scenarioId === id))
        throw new Error(`Retirement requires explicit role migration: ${id}`);
      catalog.scenarios = catalog.scenarios.filter((scenario) => scenario.id !== id);
      catalog.questions = catalog.questions.filter((question) => question.scenarioId !== id);
      catalog.scenarioAliases[id] = { replacementId, sourceId, reason: retirement.reason };
    }
  }
  for (const kind of ['scenarios', 'roles']) {
    for (const record of catalog[kind]) {
      if (record.support !== 'research') throw new Error('Research cannot certify execution');
      record.sourceIds = record.sourceIds.filter((id) => sourceIds.has(id));
    }
  }
  return catalog;
}

/** Editorial punctuation only. Frozen source files and hashes remain intact. */
export function displayPunctuation(value) {
  if (typeof value === 'string')
    return value.replace(/\s*\u2014\s*/g, /[\u0600-\u06ff]/.test(value) ? '، ' : ', ');
  if (Array.isArray(value)) return value.map(displayPunctuation);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, displayPunctuation(item)]));
  return value;
}
