# Independent research reconciliation review

Date: 2026-11-23

## Scope and boundary

This review inspects the catalog, research additions, research update files, dossier presentation, and existing role artwork mapping. It does not change executable rules, generated data, source material, or the application. The only file authored for this review is this report. Source access claims were checked for internal consistency; this review does not independently certify that every source contains every transcribed rule.

The initial review took place while the research owners were completing their update files. A second read-only pass inspected the actual generated catalog after integration. The early findings remain below as a trace of what was identified and corrected.

## Final integrated result

The final generated file inspected contains 30 scenario records, 202 role-version records, 199 source records, 177 questions, and 22 search log entries. No remaining structural or content-reconciliation blocker was found within this review's stated scope.

The actual output passed these read-only assertions:

- Scenario, role, source, and question IDs are unique.
- Every scenario and role has a nonempty source list, every referenced source resolves, and every role refers to an existing scenario.
- All scenario records retain 20 descriptive fields; all role records retain 10.
- All 30 scenario records and all 202 role records remain `research`. None was promoted to executable or validated support by this reconciliation.
- All question scenario/source links resolve. Every resolved question includes an answer and at least one source.
- `unknown_panahban` is absent from current scenario records. Its retirement trace points to Dadestan, and all nine Dadestan role records, including `CLD-R05`, remain present.
- The source and rule references inside all three dossiers resolve to records in their respective dossiers.
- Known source IDs cited inside catalog descriptions and fields are included in each record's source list.
- No U+2014 character remains in any string in the generated catalog.
- All 202 role asset-status fields now describe the local project SVGs with a separate `PROJECT-ART-20261123` evidence record.

Question statuses in this snapshot are 127 open, 23 conflicting, 19 requiring an edition, and 8 resolved. The 169 unresolved questions have priorities P0: 148, P1: 18, and P2: 3. These are actual remaining research decisions, not a claim that every scenario is complete. No release approval follows from this review.

### Disposition of review findings

| Finding | Final observed disposition                                                                                                                                                                                                  |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F01     | `unknown_coolly` now cites `EXT-COOLLY-SEARCH`, explicitly described as a search-method record with no claim to identify the source or establish rules.                                                                     |
| F02     | The baseline token parser handles whitespace and colon delimiters. All representative roles retain `P11` and `S03c`; Mythic patches retain distinct `P10`, name, and newer evidence sources. No dangling source ID remains. |
| F03     | JSON and Markdown Dadestan dossiers record the user's clarification, removal of the duplicate scenario, and preservation of the Guardian role. They retain the boundary against inferring unknown rules.                    |
| F04     | The dossier panel explains that it records evidence at its review date and directs readers to current questions and scenario details for later findings.                                                                    |
| F05     | All role asset fields use the new project artwork statement. The supporting source explicitly separates artwork from rule validation and automation.                                                                        |
| F06     | Zeus research scope now includes the secondary Farid profile and retains the experimental-version and incomplete-rule limitations.                                                                                          |
| F07     | Mythic doctor and sniper fields explicitly distinguish the prior `P10` extraction from the README profile. A common effect-order contract is not claimed.                                                                   |
| F08     | Hunter's target explicitly names the Hunter as the voter. Robber and Drunk victory wording follows the final card and qualifies village membership.                                                                         |
| F09     | `CAPO-R-DETECTIVE` is present as a secondary-source descriptive record. It has a cited wake position, explicitly incomplete targets and interactions, and `research` support.                                               |

The added role names map to existing original art: Looney Werewolf to `werewolf`, Looney Villager to `citizen`, and Capo Detective to `detective`. This is a static exact-name registry check. Runtime typechecking, tests, browser checks, and release gates are handled separately by the coordinator.

## Initial snapshot inspected

- The generated catalog still contained 31 scenario records, 199 role records, and 78 sources before integration.
- The new Looney addition contained `AYAW-R-WOLF` and `AYAW-R-VILLAGER`.
- Four update files were present: core, English, extended, and identity.
- The core file had 13 scenario patches, 41 role patches, 21 new sources, 95 questions, and 7 search log entries at the latest intermediate inspection.
- The English file had 4 scenario patches, 16 role patches, 23 new sources, 15 questions, and 3 search log entries.
- The extended file was still being completed. At the initial inspection it had 13 scenario patches, 95 role patches, and 74 new sources; its question and search log arrays were not yet populated.
- The identity update contained one source, one resolved identity question, and one scenario retirement.

## Checks that passed in the inspected material

1. The identity update retires only `unknown_panahban` and records `fa_dadestan_club_lahijan` as its replacement. It does not delete `CLD-R05`, the Guardian role in Dadestan. Its evidence is explicitly the user's clarification of intended identity, not independent publisher verification of rules.
2. All inspected scenario and role records retain `support: research`. The update function rejects support promotion and does not create executable scenario definitions.
3. The four update files did not duplicate source IDs or assign competing patches to the same scenario or role ID.
4. Recognized source IDs cited inside the resulting field text were included in each record's source list. Malformed legacy source tokens are a separate issue below.
5. The two new Looney names have direct existing artwork mappings. `گرگ` and `Werewolf` resolve to `werewolf`; `روستایی` and `Villager` resolve to `citizen`. Both Persian and combined Persian/English labels are covered by the registry's exact-name mechanism.
6. The local artwork collection still contains 128 art IDs. No new art ID is needed solely because these two role-version records are added.
7. The identity update separates the user's naming clarification from the unresolved relationship between the CLUB LAHIJAN transcription and the discovered Win Complex material.
8. The English patches preserve unresolved advanced ONUW interactions as questions. They do not treat indirect BGG or RulesPal references as fully observed publisher rulings.
9. The reviewed research update JSON and new Looney addition contained no U+2014 character at the time of inspection.

## Integration findings sent to the coordinator

### F01: Empty source list on the Coolly identity lead

`extended-rules-2026-11-23.json`, scenario patch `unknown_coolly`, initially had an empty `sourceIds` array. `applyResearchUpdates` requires a nonempty resolvable source list for every patch, so the current file could not pass reconciliation. A research search record must not be misrepresented as an authoritative scenario source merely to satisfy validation. The coordinator and extended research owner were notified.

### F02: Malformed source IDs in role records

The initial core patches for `R059`, `R060`, `R062`, `R063`, and `R067` preserved fragments such as `مکانیک:` and the combined string `P11` plus a newline and `نام:`. These were not valid source IDs. A later inspection showed those five patches corrected to separate `P11`, `S03c`, and the new source ID, with explanatory attribution text.

The unpatched baseline records `R058`, `R061`, `R064`, `R065`, `R066`, and `R068` still contained the same malformed reference pattern at that inspection. The final filtering in `applyResearchUpdates` would silently drop the fragments and lose the `P11` mechanics attribution. These six records also need explicit correction or normalization that preserves the distinct name and mechanics sources.

The initial extended patches `R078` through `R086` had the equivalent malformed `P10` pattern. They were sent to the extended owner for correction. The correct source relationship must survive the fix, not merely the absence of invalid strings.

### F03: Dadestan dossier identity text was stale

`research/dossiers/dadestan-club-lahijan.json` in `identityBoundary`, and the identity section of the corresponding Markdown dossier, still stated that the old Panahban identity could not be closed. That no longer matches the explicit user clarification. The user can settle which scenario they meant without validating all rules or establishing publisher ownership.

The coordinator took ownership of this correction. No existing Guardian mechanics should be changed as a side effect.

### F04: Dossier presentation describes the old data flow

The fixed paragraph in `DossierPanel.tsx` still said that the supplement does not change the original research record. The immutable baseline remains intact, but reviewed fields are now being applied to the displayed catalog. The presentation should describe those two facts accurately. The coordinator took ownership of this wording.

## Stale fields and content risks

### F05: Artwork status contradicts the installed local art

The original `fields[8]` value on `R001` through `R190` is `طراحی نشده`. The same field on `CLD-R01` through `CLD-R09` says that final artwork has not been created. These statements are no longer true of the project's original local SVG artwork. They should describe the existing project artwork while preserving the distinction from licensed or publisher-provided art. Frozen research evidence does not need to be rewritten to correct a current UI asset-status label.

### F06: Zeus research scope is stale

`lead_zeus.fields[18]` still says that only a role list was found. The extended patch adds a readable Farid rules profile. The scope should mention that additional secondary evidence and retain the explicit limitation that the profile describes an experimental version and does not establish a final publisher edition.

### F07: Mythic timing attribution needs separation

- `R083.fields[6]` retains the older broad statement that healing precedes collisions. The newer description and limits refer to the README profile, while the scenario still says that the complete effect order is unresolved. The retained timing claim needs an explicit source/profile boundary.
- `R085.fields[6]` retains the older statement that a first mistaken shot causes self-shooting the following night. The new `fields[3]` describes the first shot killing a citizen and causing the shooter's removal, without a timing qualifier. The `P10` and README versions should be distinguished explicitly if their wording differs.

These findings identify ambiguous presentation of existing evidence, not new rules to infer.

### F08: ONUW target and final-team wording can be clearer

- `R189.fields[2]` should explicitly identify the target as the player whom the Hunter voted for. The current pronoun can be read as someone who voted for the Hunter.
- `R183.fields[4]` and `R185.fields[4]` mention village rules after saying that the final card governs victory. Robber and Drunk can hold another team's final card. Wording should apply the final card's condition and mention village membership only when the original village role remains.

The detailed dossier already distinguishes final-card identity from the original role, so this is a clarity correction supported by the existing dossier.

### F09: Capo Detective is absent from the original role registry

The new WhiteShow composition includes a Detective, but the existing Capo role records omit it. Its presence in that secondary composition supports adding a descriptive role record tied to that profile. It does not establish complete mechanics, a wake/effect priority, a canonical publisher edition, or automatic support. The coordinator already identified this omission and asked that mechanics not be guessed.

## Test and release implications

- The old artwork test fixes the catalog role count at 199. After reviewed role additions it should continue testing every record for known artwork and use the actual approved record count.
- The old Dadestan research test expects `unknown_panahban` to remain present. That expectation must change to the explicit retirement, replacement trace, and preserved `CLD-R05` record.
- No browser, offline, engine, security, accessibility, or release gate is certified by this read-only content audit.
- Scenario research support must remain distinct from executable support. Completing descriptions or discovering a video title is not evidence of a fully specified or tested scenario.
- After all owners finish, reconciliation should be run without bypassing invalid source checks, followed by checks for dangling sources, retired IDs, duplicate IDs, artwork coverage, and question status consistency.

## Handoff

All initial findings were sent to the coordinator and rechecked against the integrated output. The final result above supersedes the initial snapshot for the reviewed items. This report records a structural and content-consistency review; it is not independent source certification or a substitute for executable-rule tests, offline testing, usability testing, or final release gates.
