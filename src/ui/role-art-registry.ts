import { baseArtwork } from './role-art-base';
import { identityArtwork } from './role-art-identities';

export const roleArtwork = { ...baseArtwork, ...identityArtwork };
export type RoleGlyphName = keyof typeof roleArtwork;
export const roleGlyphNames: readonly RoleGlyphName[] = Object.freeze(
  Object.keys(roleArtwork) as RoleGlyphName[],
);

/** Labels describe the authored visual, not verified translations of a rulebook.
 * True spelling aliases share art; named identities have their own geometry. */
const definitions: readonly (readonly [RoleGlyphName, string, string, string?])[] = [
  [
    'citizen',
    'شهروند',
    'Citizen',
    'شهروند ساده|شهروندان|روستایی|Citizen|Simple Citizen|Villager|Townsperson',
  ],
  ['mafia', 'مافیا', 'Mafia', 'مافیای ساده|مافیای بی‌اکشن|Mafia Member|Mafioso'],
  ['boss', 'رئیس مافیا', 'Mafia Boss', 'رییس مافیا|پدرخوانده|گادفادر|Godfather|Boss'],
  ['detective', 'کارآگاه', 'Detective', 'دیتکتیو|کاوشگر|Investigator'],
  ['doctor', 'دکتر', 'Doctor', 'پزشک|شفادهنده|Healer|Medic|Nurse'],
  ['sniper', 'تک‌تیرانداز', 'Sniper', 'تکتیرانداز|اسنایپر'],
  ['guardian', 'پناه‌بان', 'Guardian', 'پناهبان'],
  ['prosecutor', 'دادستان', 'Prosecutor'],
  ['trickster', 'تردست', 'Trickster'],
  ['destroyer', 'نابودگر', 'Destroyer'],
  ['werewolf', 'گرگ', 'Werewolf', 'گرگینه|Wolf'],
  ['seer', 'غیبگو', 'Seer', 'غیب‌گو|پیشگو|پیش‌گو|Oracle'],
  ['jester', 'دلقک', 'Jester', 'جوکر|جوکر (فینال)|Joker|Clown'],
  ['negotiator', 'مذاکره‌کننده', 'Negotiator', 'مذاکره کننده|دیپلمات|Diplomat'],
  ['commander', 'فرمانده', 'Commander'],
  ['priest', 'کشیش', 'Priest', 'راهب|Monk|Cleric'],
  ['thief', 'دزد', 'Thief', 'دست‌کج|سارق|Robber|Burglar'],
  ['knight', 'شوالیه', 'Knight', 'Paladin'],
  ['witch', 'جادوگر', 'Witch', 'ساحره|Sorcerer'],
  ['lover', 'عاشق', 'Lover', 'معشوق|Cupid'],
  ['merchant', 'فروشنده', 'Merchant', 'فروشنده (فینال)|تاجر|بازرگان|Trader'],
  ['journalist', 'خبرنگار', 'Journalist', 'روزنامه‌نگار|Reporter'],
  ['independent', 'مستقل', 'Independent', 'نقش مستقل|Independent role|Neutral'],
  ['card', 'کارت نقش', 'Role card'],
  ['don', 'دان', 'Don', 'دن'],
  ['capone', 'آل‌کاپن', 'Al Capone', 'آل کاپن'],
  ['illusionist', 'شعبده‌باز', 'Illusionist', 'Magician'],
  ['bomber', 'بمب‌گذار', 'Bomber', 'Bomb maker'],
  ['professional', 'حرفه‌ای', 'Professional', 'Vigilante'],
  ['gunner', 'تفنگدار', 'Gunner', 'Gunsmith'],
  ['bodyguard', 'محافظ', 'Bodyguard', 'بادیگارد|محافظ (اصلاحات)'],
  ['ocean', 'اوشن', 'Ocean'],
  ['zodiac', 'زودیاک', 'Zodiac'],
  ['armored', 'زره‌پوش', 'Armored'],
  ['executioner', 'جلاد', 'Executioner'],
  ['informant', 'خبرچین', 'Informant'],
  ['armorer', 'زره‌ساز', 'Armorer'],
  ['apothecary', 'عطار', 'Apothecary'],
  ['suspect', 'مظنون', 'Suspect'],
  ['heir', 'وارث', 'Heir'],
  ['elder', 'کدخدا', 'Village elder'],
  ['lawyer', 'وکیل', 'Lawyer', 'ساول گودمن|Saul Goodman'],
  ['matador', 'ماتادور', 'Matador'],
  ['watson', 'دکتر واتسون', 'Dr Watson', 'Doctor Watson|Watson'],
  ['leon', 'لئون حرفه‌ای', 'Léon', 'Leon'],
  ['kane', 'همشهری کین', 'Citizen Kane'],
  ['constantine', 'کنستانتین', 'Constantine'],
  ['nostradamus', 'نوستراداموس', 'Nostradamus'],
  ['pirate', 'جک اسپارو', 'Jack Sparrow', 'Pirate'],
  ['sherlock', 'شرلوک هولمز', 'Sherlock Holmes', 'Sherlock'],
  ['nato', 'ناتو', 'NATO', 'ناتو (افزوده ۱۲)'],
  ['swindler', 'شیاد', 'Swindler'],
  ['researcher', 'محقق', 'Researcher'],
  ['invulnerable', 'رویین‌تن', 'Invulnerable', 'رویین تن'],
  ['interrogator', 'بازپرس', 'Interrogator'],
  ['rebel', 'یاغی', 'Rebel'],
  ['hacker', 'هکر', 'Hacker'],
  ['guide', 'راهنما', 'Guide'],
  ['minelayer', 'مین‌گذار', 'Minelayer'],
  ['soldier', 'سرباز', 'Soldier', 'سرباز (افزوده ۱۲)'],
  ['hostagetaker', 'گروگانگیر', 'Hostage taker', 'گروگان‌گیر'],
  ['commando', 'تکاور', 'Commando'],
  ['watchman', 'نگهبان', 'Watchman', 'Guard'],
  ['consort', 'کانسرت', 'Consort', 'کانسُرت'],
  ['ninja', 'نینجا', 'Ninja'],
  ['terrorist', 'تروریست', 'Terrorist'],
  ['zahhak', 'ضحاک', 'Zahhak'],
  ['owl', 'بوف', 'Owl'],
  ['afrasiab', 'افراسیاب', 'Afrasiab'],
  ['simurgh', 'سیمرغ', 'Simurgh'],
  ['jamasp', 'جاماسپ', 'Jamasp'],
  ['kaveh', 'کاوه', 'Kaveh'],
  ['rostam', 'رستم', 'Rostam'],
  ['arash', 'آرش', 'Arash'],
  ['hannibal', 'هانیبال', 'Hannibal'],
  ['shadow', 'مافیا سایه', 'Shadow mafia', 'مافیای سایه'],
  ['hero', 'قهرمان', 'Hero'],
  ['avenger', 'انتقامجو', 'Avenger', 'انتقام‌جو|اونجر'],
  ['architect', 'معمار', 'Architect'],
  ['ranger', 'اسنایپر الیت', 'Elite sniper', 'اسنایپر الیت (رنجر)|رنجر|Ranger'],
  ['fan', 'طرفدار', 'Fan'],
  ['lecter', 'دکتر لکتر', 'Dr Lecter', 'Doctor Lecter'],
  ['survivor', 'جان‌سخت', 'Survivor'],
  ['mayor', 'شهردار', 'Mayor'],
  ['psychiatrist', 'روانپزشک', 'Psychiatrist'],
  ['sleepwalker', 'خوابگرد', 'Sleepwalker', 'خوابگرد (فینال)'],
  ['kessler', 'سرهنگ کسلر', 'Colonel Kessler'],
  ['reinhardt', 'راینهارت', 'Reinhardt'],
  ['gestapo', 'گشتاپوی ساده', 'Plain Gestapo'],
  ['pilot', 'خلبان', 'Pilot'],
  ['curtis', 'کرتیس', 'Curtis'],
  ['pascal', 'دکتر پاسکال', 'Dr Pascal', 'Doctor Pascal'],
  ['rescuer', 'مامور نجات', 'Rescuer', 'مأمور نجات'],
  ['customer', 'مشتری', 'Customer'],
  ['mafia-guardian', 'محافظ مافیا', 'Mafia bodyguard'],
  ['assassin', 'قاتل حرفه‌ای', 'Assassin'],
  ['judge', 'قاضی', 'Judge'],
  ['gravedigger', 'گورکن', 'Gravedigger'],
  ['bruiser', 'گردن‌کلفت', 'Bruiser'],
  ['angel', 'فرشته', 'Angel', 'فرشته نجات'],
  ['alert-citizen', 'شهروند هوشیار', 'Alert citizen', 'شهروند هوشیار (۱۴)'],
  ['syndicate', 'سندیکا', 'Syndicate'],
  ['escobar', 'پابلو اسکوبار', 'Pablo Escobar'],
  ['velasquez', 'خوان ولاسکز', 'Juan Velasquez'],
  ['blanco', 'گریزلدا بلانکو', 'Griselda Blanco'],
  ['bridget', 'دکتر بریجت', 'Dr Bridget', 'Doctor Bridget'],
  ['moreno', 'مورنو', 'Moreno'],
  ['martinez', 'افسر مارتینز', 'Officer Martinez'],
  ['bonaparte', 'ژنرال بناپارت', 'General Bonaparte'],
  ['chaplin', 'چارلی چاپلین', 'Charlie Chaplin'],
  ['churchill', 'وینستون چرچیل', 'Winston Churchill'],
  ['yakuza', 'یاکوزا', 'Yakuza'],
  ['masked', 'نقاب‌دار', 'Masked'],
  ['jupiter', 'ژوپیتر', 'Jupiter'],
  ['ronant', 'رونانت', 'Ronant'],
  ['devil', 'شیطان', 'Devil'],
  ['fiend', 'خبیث', 'Fiend'],
  ['liaison', 'کارآگاه رابط', 'Liaison detective'],
  ['hercules', 'هرکول', 'Hercules'],
  ['zeus', 'زئوس', 'Zeus'],
  ['doppelganger', 'همزاد', 'Doppelgänger', 'Doppelganger'],
  ['minion', 'مینیون', 'Minion'],
  ['mason', 'فراماسون', 'Mason'],
  ['troublemaker', 'آشوبگر', 'Troublemaker'],
  ['drunk', 'مست', 'Drunk'],
  ['insomniac', 'بی‌خواب', 'Insomniac'],
  ['tanner', 'دباغ', 'Tanner'],
  ['hunter', 'شکارچی', 'Hunter'],
];

export const roleArtChoices = Object.freeze(
  definitions.map(([id, fa, en]) => Object.freeze({ id, name: Object.freeze({ fa, en }) })),
);

export const normalizeRoleArtName = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const names = new Map<string, RoleGlyphName>();
for (const [id, fa, en, other = ''] of definitions) {
  const aliases = [fa, en, ...other.split('|').filter(Boolean)];
  for (const alias of aliases) {
    const key = normalizeRoleArtName(alias);
    if (names.has(key) && names.get(key) !== id) throw new Error(`Ambiguous owned artwork label: ${alias}`);
    names.set(key, id);
    // Current authorized views join both display names. Keep the entire string
    // exact; do not substring-match an unrecognized custom name.
    names.set(normalizeRoleArtName(`${alias} نام انگلیسی تایید نشده`), id);
    for (const second of aliases) names.set(normalizeRoleArtName(`${alias} ${second}`), id);
  }
}
// Historical teaching role, retained for already-saved games only.
for (const value of ['مهاجم', 'Attacker', 'مهاجم Attacker'])
  names.set(normalizeRoleArtName(value), 'assassin');

const legacy: Readonly<Record<string, RoleGlyphName>> = {
  users: 'citizen',
  villager: 'citizen',
  town: 'citizen',
  mask: 'mafia',
  godfather: 'boss',
  don: 'don',
  healer: 'doctor',
  search: 'detective',
  target: 'sniper',
  hunter: 'hunter',
  shield: 'guardian',
  guard: 'watchman',
  eye: 'seer',
  star: 'independent',
  cards: 'card',
  role: 'card',
  wolf: 'werewolf',
  judge: 'judge',
};
const owned = new Set<string>(roleGlyphNames);
export const roleArtIconId = (id: RoleGlyphName) => `art:${id}`;
export function selectedRoleArtId(iconId: string | undefined): RoleGlyphName | undefined {
  const value = iconId?.trim().toLowerCase();
  if (!value) return undefined;
  const candidate = value.startsWith('art:') ? value.slice(4) : value;
  return owned.has(candidate) ? (candidate as RoleGlyphName) : undefined;
}

/** Exact names only. Unknown IDs remain inert; explicit choices use art:<id>. */
export function resolveRoleGlyph(name: string, iconId?: string): RoleGlyphName {
  const explicit = iconId?.trim().toLowerCase();
  if (explicit?.startsWith('art:')) return selectedRoleArtId(explicit) ?? 'card';
  if (explicit && owned.has(explicit) && !['card', 'mafia', 'citizen', 'independent'].includes(explicit))
    return explicit as RoleGlyphName;
  const named = names.get(normalizeRoleArtName(name));
  if (named) return named;
  if (explicit && owned.has(explicit)) return explicit as RoleGlyphName;
  return explicit && Object.hasOwn(legacy, explicit) ? legacy[explicit] : 'card';
}
