# Original role illustration system

## Current inventory

The application includes **128 original local vector illustrations**: the 24 previously introduced visual families and 104 additional identity illustrations. All geometry is authored in this repository. No publisher art, stock icon set, emoji, external SVG, remote sprite, raster dependency or online font is used for these illustrations.

The exact artwork inventory and bilingual chooser labels live in `src/ui/role-art-registry.ts`. The initial families are in `src/ui/role-art-base.tsx`; the additional identity drawings are in `src/ui/role-art-identities.tsx`. `src/ui/role-art-palette.ts` supplies theme-controlled pigment. `src/ui/RoleGlyph.tsx` handles presentation, team seals and optional edition marks.

All **202 current research role/version records** resolve to a named illustration, with no neutral-card fallback. This includes the nine Dadestan identities, the Shahnameh identities, named Mafia characters and every currently cataloged One Night role. The registry preserves real spelling aliases. Different mechanics are still identified by their scenario and rules revision, not by their illustration.

Examples of the expanded visual vocabulary:

| Identity                                         | Authored visual cue                                                                                             |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Prosecutor / judge                               | Sealed case file with pen / gavel and bench; separate drawings                                                  |
| Detective / interrogator / liaison               | Eye in magnifier / interview chair and overhead lamp / magnifier with communication bubble                      |
| Doctor / Watson / Lecter / Pascal / Bridget      | Medical bag / bowler and stethoscope / restraint mask and utensils / bandage roll / medical cap and stethoscope |
| Guardian / bodyguard / watchman / Mafia guard    | Shelter inside shield / suited guard with earpiece / flame lantern / shield with a distinct mask                |
| Bomber / minelayer / destroyer                   | Round fuse device / ground device / two identity cards split by a strike                                        |
| Arash / Kaveh / Rostam / Simurgh                 | Bow / banner and hammer / heroic animal headdress / winged bird                                                 |
| Doppelgänger / Troublemaker / Insomniac / Tanner | Overlapping mirrored faces / two exchanged cards / open eye with moon and pillow / worked hide                  |
| Architect / hacker / apothecary                  | Drawing triangle / terminal / herbal flask                                                                      |

These are symbolic visual treatments. They do not assert a role ability, a verified English rules translation, team affiliation or source endorsement. Named-character imagery is newly drawn symbolic geometry, not a traced portrait or copied product asset. An art label such as a character name is a chooser label; the research records and provenance remain unchanged.

## Integration and privacy

Use `RoleGlyph({ name, iconId?, team?, size?, className?, versionKey? })` beside a visible role label. It has a shared 64 × 64 view box and defaults to 64 pixels. The component is memoized and contains no animation or network behavior. SVGs are decorative (`aria-hidden`, not focusable); adjacent role and team text supply their accessible meaning.

Only mount a role-specific illustration in an already authorized role view. Concealed cards and public seats must not contain role-specific artwork or hidden team markers. Their DOM attributes and shapes would leak the secret role. Existing disclosure and print gates remain mandatory.

Known teams have distinct lower-corner seals: shield for town, diamond for Mafia and four-point star for independent. Unknown team values receive no inferred seal. Neither role name nor art selection assigns a team.

`versionKey` adds a small deterministic four-part border mark at 64 pixels and above. It uses dots and short ticks along the lower border, leaving hats, crowns and face silhouettes clear. It helps differentiate repeated art across rules revisions. It is a 16-bit visual cue and can collide: it is **not** a unique identifier, trust signature or security guarantee. The adjacent scenario/revision label remains authoritative. The raw key never enters SVG text or markup.

## Safe exact mapping and custom selection

The previous substring and broad-regex matching has been removed. The resolver uses exact normalized Persian/English names and explicit aliases, including the current joined bilingual labels. For example, Doctor, Watson, Lecter, Pascal and Bridget have distinct entries; a custom name merely containing the word Doctor does not silently acquire a doctor illustration.

An imported icon ID remains inert data. Only fixed owned identifiers can choose geometry. There are no dynamic imports, paths, SVG markup, URLs, styles, scripts or remote assets derived from imported fields. Unknown names/IDs resolve to the neutral card.

The Builder chooser uses:

- `roleArtChoices`: one stable ID with Persian and English label for every owned drawing.
- `roleArtIconId(id)`: emits `art:<id>` for an explicit user choice.
- `selectedRoleArtId(iconId)`: returns only a recognized owned choice.

The `art:` form always takes precedence, including neutral card, Mafia and Citizen. It lets a user deliberately choose any owned drawing even if the name resembles an existing role. An unknown explicit `art:` identifier safely resolves to the card. Existing legacy IDs such as `users`, `mask`, `shield` and `search` retain compatibility with name-based mapping in saved scenarios. Bare descriptive owned IDs also remain supported.

## Palette and small sizes

The palette exposes `--role-glyph-accent`, `--role-glyph-ink`, `--role-glyph-paper`, `--role-glyph-surface`, `--role-glyph-edge` and `--role-glyph-brass`. Opaque paper/ink surfaces and restrained garnet/brass details suit the light and dark themes. Geometry stays within the common frame. Larger silhouettes remain distinguishable at 28–32 pixels; finer portrait details and the optional edition mark are intended for 64 pixels and above. Team text and name labels remain present at every size.

## Verification at this checkpoint

- `npm run typecheck` passed after the registry, new artwork and exports were added.
- `npm test -- tests/catalog/role-glyphs.test.ts`: **8 tests passed**. Coverage includes all 199 records and their joined bilingual labels, distinct identities previously collapsed by regex, all explicit chooser values, malformed/prototype/remote identifiers, decorative accessibility, explicit team handling and bounded edition cues.
- A temporary contact sheet with all 128 drawings at 72 and 28 pixels was generated for integration visual review. Visual inspection and page-level privacy/offline checks are recorded by the integrating task, rather than asserted by this component test result.

The application mark and installed PWA icons remain separate owned assets. Their prior deterministic rendering evidence is in `quality/icon-rendering.json`. This artwork expansion does not change research completeness or automated scenario support.

## Semantic refinement on 2026-11-23

Twenty-five existing drawings were refined after reviewing the whole inventory at 72 and 28 pixels. The nine Dadestan identities now have clearer subject cues: Citizen shows a resident, Guardian an open shelter within a shield, Detective an eye within a magnifier, Prosecutor a sealed case file and pen, Destroyer two split identity cards, Trickster contrasting face cards, Doctor a centered medical bag emblem, Sniper an optic and cartridge, and Boss a fedora with coat lapels. These illustrations suggest the role identity without replacing its rules text or encoding an unsupported result.

Fourteen additional refinements separate close visual families: `bodyguard`, `ocean`, `watson`, `interrogator`, `watchman`, `lecter`, `pascal`, `mafia-guardian`, `judge`, `bridget`, `liaison`, `doppelganger`, `troublemaker` and `insomniac`. Seer and Priest were also redrawn, bringing the changed drawings to 25. Seer uses a crystal ball, while Insomniac uses an awake eye with a moon; Priest uses an open book, distinct from the Guardian shelter.

All 128 IDs, exact aliases, explicit `art:` selections, team seals and privacy requirements are retained. The drawing changes add no dependency, animation, image download or runtime lookup. The shared edition mark was simplified and moved below the silhouettes for all drawings. Type checking and all eight role-glyph tests passed after the change; both light and dark pigment contact sheets were visually inspected. See `quality/role-art-refinement-2026-11-23.md` for the exact scope and limits.

## Scenario covers and final integration

`src/features/catalog/ScenarioGlyph.tsx` maps 29 current scenario/family records to relevant owned illustrations instead of repeating a book icon. Dadestan uses the sealed prosecutor case, Zodiac the marked dial, Negotiation the handshake, Shahnameh the Simurgh, and the named Godfather variants their distinct identities. The unresolved Coolly record uses a search symbol. These covers are editorial identity cues; they do not certify origin, rules or runtime support.

The final role coverage is 202 records after adding the two missing Looney core roles and the Capo detective record. The drawing inventory remains 128; 25 existing drawings were refined in this pass. Current integration evidence is in `quality/scenario-research-review-2026-11-23.md`. Earlier test counts above retain their original scope.
