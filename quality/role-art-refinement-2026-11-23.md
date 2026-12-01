# Role-art semantic refinement

Date: 2026-11-23, America/Los_Angeles.

## Observed design issues

Reviewing the existing 128-drawing contact sheet showed four avoidable ambiguities: Prosecutor used a general justice scale, Guardian resembled a religious monument, Destroyer resembled a timer, and Detective contained a small spiral with weak meaning. The upper edition ornament also competed with hats, crowns and faces. Several related role families were recognizable at large sizes but could be separated more clearly at 28 pixels.

## Changes

Twenty-five existing drawings were refined. Their 128 stable artwork IDs and the exact role-name resolver remain unchanged.

| Artwork IDs                                 | Clearer subject cues                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `citizen`, `boss`                           | Resident within a house; fedora, shadow and coat lapels                            |
| `detective`, `doctor`, `sniper`             | Eye within a magnifier; centered medical bag emblem; optic and cartridge           |
| `guardian`, `prosecutor`                    | Open shelter inside a shield; sealed case file with pen                            |
| `trickster`, `destroyer`                    | Contrasting face cards; two identity cards split by a strike                       |
| `seer`, `priest`                            | Crystal ball; open book                                                            |
| `bodyguard`, `watchman`, `mafia-guardian`   | Earpiece and suit; flame lantern; shield with a separate mask                      |
| `watson`, `lecter`, `pascal`, `bridget`     | Bowler/stethoscope; restraint mask/utensils; bandage roll; medical cap/stethoscope |
| `judge`, `interrogator`, `liaison`          | Gavel/bench; interview chair/lamp; magnifier/communication bubble                  |
| `ocean`                                     | Vault door with handle and wheel                                                   |
| `doppelganger`, `troublemaker`, `insomniac` | Mirrored overlapping faces; exchanged cards; awake eye with moon and pillow        |

The edition ornament now uses dots and short ticks at the lower border. It is only rendered at 64 pixels and above. Its bounded 16-bit calculation and metadata are unchanged; it is a visual cue, not a unique identifier, verification mark or rules assertion. Lower placement avoids the observed collision with high silhouettes.

The drawings remain fixed local vector geometry. No dependency, external asset, imported SVG, remote URL, active markup, animation or new runtime lookup was introduced. These are symbolic identity cues and do not claim additional game mechanics. Named characters remain original symbolic treatments rather than traced likenesses or copied publisher art.

## Verification performed

- `npm run typecheck`: passed.
- `npm test -- tests/catalog/role-glyphs.test.ts`: eight tests passed in one file. The existing expectations cover all 199 role/version records, exact identity distinctions, all owned chooser values, hostile and unknown identifiers, decorative accessibility, team handling and edition mark bounds.
- Generated all 128 drawings at both 72 and 28 pixels using React static rendering, then rendered local SVG contact sheets with Inkscape.
- Inspected the complete sheets in light and dark pigments. No clipping or missing drawings was observed. The nine Dadestan identities and closely related families listed above are visually separate.
- Role illustration count, registry aliases, `art:` selections, concealed-role placement contract, public projection and scenario rules were not changed by this art task.

The contact sheets were transient QA artifacts at `/tmp/mafia-role-art-refined-light.svg`, `/tmp/mafia-role-art-refined-light.png`, `/tmp/mafia-role-art-refined-dark.svg` and `/tmp/mafia-role-art-refined-dark.png`. The actual deliverable is the source geometry; the sheets are not new bundled runtime assets.

This is vector/component verification. It does not claim physical-device, full accessibility, browser-offline or game-rule acceptance. Integration and final build evidence are owned by the parent task.
