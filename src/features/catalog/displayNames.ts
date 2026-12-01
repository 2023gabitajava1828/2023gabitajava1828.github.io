import type { Language } from '../../ui/preferences';

/** Short navigation labels only. Published names, aliases and provenance remain
 * unchanged in the research records and are available in source details. */
const scenarioNames: Record<string, Record<Language, string>> = {
  fa_classic_mp10: { fa: 'کلاسیک مافیا پرشین', en: 'Classic (Mafia Persian)' },
  fa_advanced: { fa: 'کلاسیک پیشرفته', en: 'Advanced Classic' },
  fa_zodiac: { fa: 'زودیاک', en: 'Zodiac' },
  fa_negotiation: { fa: 'مذاکره', en: 'Negotiator' },
  fa_capo: { fa: 'کاپو', en: 'Capo' },
  fa_godfather_nost: { fa: 'پدرخوانده، نوستراداموس', en: 'Godfather (Nostradamus)' },
  fa_godfather_jack: { fa: 'پدرخوانده ۲، جک اسپارو', en: 'Godfather 2 (Jack Sparrow)' },
  fa_godfather_sherlock: { fa: 'پدرخوانده ۳، شرلوک', en: 'Godfather 3 (Sherlock)' },
  fa_bazpors: { fa: 'بازپرس', en: 'Interrogator' },
  fa_representative: { fa: 'نماینده', en: 'Representative' },
  fa_commando: { fa: 'تکاور، ناتو سلامت', en: 'Ranger (Nato Salamat)' },
  fa_nato_alias: { fa: 'ناتو', en: 'NATO' },
  fa_mythic12: { fa: 'میتیک ۱۲ نفره', en: 'Mythic (12 players)' },
  fa_mythic10: { fa: 'میتیک ۱۰ نفره لجندری', en: 'Mythic (Legendary 10-player)' },
  fa_shahnameh: { fa: 'شاهنامه', en: 'Shahnameh' },
  fa_hannibal: { fa: 'هانیبال', en: 'Hannibal' },
  fa_nights: { fa: 'شب‌های مافیا', en: 'Mafia Nights' },
  fa_citizen_tv: { fa: 'شهروند و مافیا', en: 'Citizen and Mafia' },
  fa_secretarmy: { fa: 'ارتش سری', en: 'Secret Army' },
  fa_jester: { fa: 'دلقک', en: 'Jester (RoundGangs)' },
  fa_octopus: { fa: 'اختاپوس مخوف', en: 'Dread Octopus' },
  fa_elclasico: { fa: 'الکلاسیکو', en: 'El Clasico' },
  fa_masked: { fa: 'نقاب‌دار', en: 'Masked' },
  unknown_coolly: { fa: 'Coolly Teacher', en: 'Coolly Teacher' },
  lead_zeus: { fa: 'زئوس', en: 'Zeus' },
  fa_werewolf_unspecified: { fa: 'گرگینه، نسخه نامشخص', en: 'Werewolf (unspecified variant)' },
  ww_plotkin: { fa: 'گرگینه پلاتکین', en: 'Werewolf (Plotkin)' },
  onuw_base_2015: { fa: 'گرگینه یک‌شب، نسخه پایه', en: 'One Night Ultimate Werewolf' },
  ayaw_looney: { fa: 'گرگینه لوونی لبز', en: 'Are You A Werewolf?' },
  fa_dadestan_club_lahijan: { fa: 'دادستان', en: 'Prosecutor' },
};

export function researchScenarioName(record: { id: string; name: string }, language: Language) {
  return scenarioNames[record.id]?.[language] ?? record.name;
}

export function researchRoleName(record: { name: string; english: string }, language: Language) {
  return language === 'en' && /[A-Za-z]/.test(record.english) ? record.english : record.name;
}

export function researchTeamName(team: string, language: Language) {
  if (language === 'fa') return team;
  return (
    (
      {
        مافیا: 'Mafia',
        شهروند: 'Citizen',
        مستقل: 'Independent',
        گرگ: 'Werewolf',
        روستایی: 'Villager',
      } as Record<string, string>
    )[team] ?? team
  );
}
