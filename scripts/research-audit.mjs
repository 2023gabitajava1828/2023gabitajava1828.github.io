/** A location inventory, not a rules oracle. Partial text is retained verbatim so
 * a review flag cannot accidentally turn an unresolved rule into a fact. */
export const scenarioFieldLabels = [
  'منابع و تاریخ‌ها',
  'نسخه‌ها و اختلاف‌ها',
  'تعداد و ترکیب',
  'نقش‌ها',
  'تکرار و محدودیت نقش',
  'شروع و معارفه',
  'ترتیب بیداری',
  'ترتیب اثرها',
  'صحبت و رأی',
  'نصاب و تساوی',
  'محدودیت توانایی',
  'تعامل‌ها',
  'شرایط برد',
  'استثناها',
  'اختلاف‌های باز',
  'پیچیدگی',
  'پشتیبانی موتور',
  'مثال دور',
  'دامنه پژوهش',
  'شواهد آزمون',
];
export const roleFieldLabels = [
  'زمان فعال شدن',
  'تعداد استفاده',
  'هدف‌های مجاز',
  'تعامل‌ها',
  'برد اختصاصی',
  'ترتیب بیداری',
  'ترتیب اثر',
  'سطح شاهد',
  'دارایی گرافیکی',
  'آزمون',
];
const uncertainty =
  /نامشخص|نامعلوم|استخراج نشده|در دسترس نیست|دریافت نشده|احراز نشده|روشن نیست|مشخص نیست|ذکر نشده|بیان نشده|تصریح نشده|ارائه نشده|تعیین نشده|خوانده نشده|تایید نشده|تأیید نشده|قطعی نیست|ابهام|مبهم|اختلاف|متناقض|ناسازگار|موارد باز|کامل نیست|نیاز(?:مند| به).*(?:تعیین|تصریح|تایید|استخراج|منبع|نسخه|مدرک|پرسش)/;
export const isMissingResearchValue = (value) =>
  !value?.trim() || /^(?:نامشخص[\s،,:;\u2014-]*)?استخراج نشده[.\s]*$/.test(value);
export const needsResearchReview = (value) => isMissingResearchValue(value) || uncertainty.test(value);

export function auditResearch(catalog) {
  const gaps = [];
  const add = (record, kind, field, value, category) => {
    if (!needsResearchReview(value)) return;
    gaps.push({
      id: `${record.id}:${field}`,
      scenarioId: kind === 'scenario' ? record.id : record.scenarioId,
      recordId: record.id,
      kind,
      field,
      category,
      status: isMissingResearchValue(value) ? 'missing' : 'partial',
    });
  };
  for (const scenario of catalog.scenarios) {
    add(scenario, 'scenario', 'creator', scenario.creator, 'provenance');
    scenario.fields.forEach((value, index) => {
      // Engine and test status are implementation facts, not missing game rules.
      if ([16, 19].includes(index)) return;
      const category = [0, 1, 18].includes(index)
        ? 'provenance'
        : [15, 17].includes(index)
          ? 'documentation'
          : 'rule';
      add(scenario, 'scenario', index, value, category);
    });
  }
  for (const role of catalog.roles) {
    add(role, 'role', 'description', role.description, 'rule');
    add(role, 'role', 'team', role.team, 'rule');
    role.fields.slice(0, 7).forEach((value, index) => add(role, 'role', index, value, 'rule'));
  }
  return {
    method:
      'Explicit missing-value and uncertainty-marker inventory, plus reviewed questions. A partial field can contain both established facts and unresolved details. Flags do not determine rules or support.',
    scenariosReviewed: catalog.scenarios.map((scenario) => scenario.id),
    gaps,
  };
}

const statusFa = {
  resolved: 'پاسخ مستند ثبت شد',
  open: 'پاسخ کافی پیدا نشده',
  conflicting: 'اختلاف منابع',
  'requires-edition': 'انتخاب نسخه لازم است',
};
export function renderResearchQuestionsMarkdown(catalog) {
  const audit = catalog.researchAudit;
  const questions = catalog.questions;
  const open = questions.filter((question) => question.status !== 'resolved');
  const lines = [
    '# دفتر پرسش‌ها و اختلاف‌های سناریوهای مافیا',
    '',
    `تاریخ بازبینی: ${catalog.asOf}`,
    '',
    `دامنه: ${catalog.scenarios.length} پرونده سناریو، ${catalog.roles.length} رکورد نقش و نسخه، ${catalog.sources.length} منبع.`,
    '',
    `پرسش‌های مشخص: ${questions.length}؛ پاسخ مستند ثبت‌شده: ${questions.length - open.length}؛ موارد باز، اختلافی یا وابسته به انتخاب نسخه: ${open.length}.`,
    '',
    '## چگونه این دفتر را بخوانیم',
    '',
    'پاسخ ثبت‌شده فقط در دامنه همان منبع و نسخه معتبر است. راهنمای ثانویه، حکم رسمی سازنده یا اجرای خودکار تاییدشده محسوب نمی‌شود. هر پرسش، پاسخ فعلی، منبع و شاهد لازم برای بستن ابهام را دارد. P0 روی نتیجه یا محرمانگی بازی اثر مستقیم دارد؛ P1 برای اجرای کامل لازم است؛ P2 به انتساب، تاریخ یا مستندسازی مربوط است.',
    '',
    'بخش «ممیزی بخش‌های ناقص» تمام خانه‌های خالی و متن‌های دارای نشانگر ابهام را فهرست می‌کند. این شمارش، تعداد قواعد مستقل نیست. یک متن ممکن است هم داده معلوم و هم بخش نامعلوم داشته باشد. وضعیت موتور و نبود آزمون در این شمارش قواعد قرار نمی‌گیرد. متن کامل هر خانه حفظ شده تا ابهامی پشت یک برچسب کلی پنهان نشود.',
    '',
    'نام قبلی پناهبان با تایید کاربر به دادستان ارجاع داده شد. سناریوی مستقلی با آن نام در فهرست جاری وجود ندارد؛ نقش پناه‌بان داخل دادستان حفظ شده است.',
    '',
    '## نمای کلی',
    '',
    '| سناریو | پاسخ ثبت‌شده | پرسش باز یا اختلافی | خانه کاملا خالی | خانه دارای بخش نیازمند بازبینی |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  const safe = (value) => String(value).replaceAll('|', '/').replaceAll('\n', ' ');
  for (const scenario of catalog.scenarios) {
    const related = questions.filter((question) => question.scenarioId === scenario.id);
    const gaps = audit.gaps.filter((gap) => gap.scenarioId === scenario.id);
    lines.push(
      `| ${safe(scenario.name)} | ${related.filter((q) => q.status === 'resolved').length} | ${related.filter((q) => q.status !== 'resolved').length} | ${gaps.filter((g) => g.status === 'missing').length} | ${gaps.filter((g) => g.status === 'partial').length} |`,
    );
  }
  for (const scenario of catalog.scenarios) {
    lines.push('', `## ${scenario.name}`, '', `شناسه: ${scenario.id}`, '');
    const related = questions
      .filter((question) => question.scenarioId === scenario.id)
      .sort(
        (a, b) =>
          (a.status === 'resolved') - (b.status === 'resolved') || a.priority.localeCompare(b.priority),
      );
    for (const question of related) {
      lines.push(
        `### ${question.id}`,
        '',
        `وضعیت: ${statusFa[question.status]} | اولویت: ${question.priority}`,
        '',
        `**پرسش:** ${question.questionFa}`,
        '',
        `**نتیجه پژوهش:** ${question.answerFa || 'پاسخ مستند کافی ثبت نشده است.'}`,
        '',
        `**برای تعیین تکلیف:** ${question.neededEvidence}`,
        '',
        `منابع: ${question.sourceIds.join('، ') || 'مرجع شناسایی نشده'}`,
        '',
      );
      for (const url of new Set(question.evidenceUrls ?? []))
        if (/^https?:\/\//.test(url)) lines.push(`- ${url}`);
      lines.push('');
    }
    const gaps = audit.gaps.filter((gap) => gap.scenarioId === scenario.id);
    if (gaps.length) {
      lines.push(
        '### ممیزی بخش‌های ناقص',
        '',
        'متن فعلی هر بخش در ادامه آمده است. این موارد علاوه بر پرسش‌های بالا هستند و می‌توانند به همان پرسش‌ها مربوط باشند.',
        '',
      );
      for (const gap of gaps) {
        const record =
          gap.kind === 'scenario' ? scenario : catalog.roles.find((role) => role.id === gap.recordId);
        const fieldName =
          typeof gap.field === 'number'
            ? (gap.kind === 'scenario' ? scenarioFieldLabels : roleFieldLabels)[gap.field]
            : { creator: 'انتساب سازنده', description: 'شرح نقش', team: 'تیم' }[gap.field];
        const value = typeof gap.field === 'number' ? record.fields[gap.field] : record[gap.field];
        lines.push(
          `- **${record.name}، ${fieldName}** (${gap.id}؛ ${gap.status === 'missing' ? 'داده استخراج نشده' : 'بخش نیازمند بازبینی'}): ${safe(value)}`,
        );
      }
      lines.push('');
    }
  }
  lines.push('## منابع و حدود دسترسی', '');
  for (const source of catalog.sources) {
    lines.push(
      `### ${source.id}: ${source.title}`,
      '',
      `ناشر: ${source.publisher}`,
      '',
      `تاریخ منبع: ${source.sourceDate}؛ تاریخ دسترسی: ${source.accessedAt}`,
      '',
      `مشاهده: ${source.access}`,
      '',
      `نسبت منبع: ${source.relationship}`,
      '',
      `حدود شاهد: ${source.limits || 'در رکورد منبع ثبت نشده است.'}`,
      '',
    );
    if (/^https?:\/\//.test(source.url)) lines.push(source.url, '');
  }
  lines.push('## دفتر جست‌وجو', '');
  for (const entry of catalog.researchSearchLog) {
    lines.push(
      `### ${entry.scenarioIds.join('، ')}`,
      '',
      `عبارت‌ها: ${entry.queries.join('؛ ')}`,
      '',
      `دسترسی: ${entry.access}`,
      '',
      `نتیجه: ${entry.conclusion}`,
      '',
    );
    for (const url of entry.urls ?? []) if (/^https?:\/\//.test(url)) lines.push(`- ${url}`);
    lines.push('');
  }
  return `${lines
    .map((line) => line.trimEnd())
    .join('\n')
    .trimEnd()}\n`;
}
