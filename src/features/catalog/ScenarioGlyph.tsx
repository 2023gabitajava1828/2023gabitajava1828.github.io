import { Icon } from '../../ui/Icons';
import { RoleGlyph, type RoleGlyphName } from '../../ui/RoleGlyph';

// Editorial cover symbols only. They do not define roles, teams or rules.
const artwork: Readonly<Record<string, RoleGlyphName>> = {
  fa_classic_mp10: 'mafia',
  fa_advanced: 'don',
  fa_zodiac: 'zodiac',
  fa_negotiation: 'negotiator',
  fa_capo: 'capone',
  fa_godfather_nost: 'nostradamus',
  fa_godfather_jack: 'pirate',
  fa_godfather_sherlock: 'sherlock',
  fa_bazpors: 'interrogator',
  fa_representative: 'syndicate',
  fa_commando: 'commando',
  fa_nato_alias: 'nato',
  fa_mythic12: 'ninja',
  fa_mythic10: 'bodyguard',
  fa_shahnameh: 'simurgh',
  fa_hannibal: 'hannibal',
  fa_nights: 'sleepwalker',
  fa_citizen_tv: 'citizen',
  fa_secretarmy: 'gestapo',
  fa_jester: 'jester',
  fa_octopus: 'syndicate',
  fa_elclasico: 'escobar',
  fa_masked: 'masked',
  lead_zeus: 'zeus',
  fa_werewolf_unspecified: 'werewolf',
  ww_plotkin: 'werewolf',
  onuw_base_2015: 'seer',
  ayaw_looney: 'werewolf',
  fa_dadestan_club_lahijan: 'prosecutor',
};

export function ScenarioGlyph({ id, name }: { id: string; name: string }) {
  const iconId = artwork[id];
  return iconId ? (
    <RoleGlyph name={name} iconId={iconId} versionKey={id} size={64} />
  ) : (
    <Icon name="search" size={29} />
  );
}
