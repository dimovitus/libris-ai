# RPG checks v2 — 2026-10-04

## Equipment categories

Optional `category` is gear, weapon, armor or consumable. Unspecified remains
unspecified for legacy/imported items. Setup and session inventory show the type.
It is metadata only: no implicit damage reduction, attacks, auto-consumption or
equipping is inferred. Starting-item metadata is host-owned across AI generation.
81 tests pass, including category validation, save replay and SQLite/backup
round-trip; native UI for this increment has not yet been smoke-tested.

## Purchased GURPS secondaries

Optional host-owned `gurpsSecondary` stores signed Speed (quarter increments) and
Move (integer increments) adjustments. Speed is adjusted before flooring Move and
Dodge; purchased Move does not affect Dodge. Displayed point cost is Speed × 20
plus Move × 5. No campaign budget or GM permission is inferred.
Source: [SJ Games Fourth Edition update](https://www.sjgames.com/gurps/resources/4eupdate.pdf).
Absent adjustments retain existing values. Initial negative derived values are
rejected; later stat reductions clamp displayed Speed/Move at zero. Bounds ±20
Speed and ±100 Move are application limits, not tabletop campaign permissions.
81 tests pass; regression covers independent Dodge/Move behavior, fractions,
malformed metadata, wrong-system settings and save replay. These are display
calculations, not automated combat, fatigue or injury rules.

## Equipment increment

GURPS now displays base BL, Basic Speed, Basic Move, Dodge and encumbrance levels
0–4. Limits are BL × 1/2/3/6/10; movement uses fifths with integer arithmetic to
avoid floating-point boundary errors. Unknown item weights suppress final level,
Move and Dodge. Above 10×BL is outside the normal table, not silently level 4.
This is an unmodified base sheet, excluding bought secondary attributes, special
traits, injuries and fatigue. No skill roll or save replay is changed.
Sources: [official character sheet](https://www.sjgames.com/gurps/resources/CharacterSheet.pdf)
and [official Fourth Edition update](https://www.sjgames.com/gurps/resources/4eupdate.pdf).
80 automated tests pass, including every encumbrance boundary, BL rounding,
fractional speed, unknown weights and state immutability.
Browser QA verified the live 40 -> 40.01 lb transition at ST 10:
level 1 / Move 4 / Dodge 7 becomes level 2 / Move 3 / Dodge 6.
Screenshot: `play-gurps-load-2026-10-04.png`. Windows release build succeeded.

All profiles support optional unit weight (`weightLb`) and a live known-weight
total from current inventory counts. Missing weight remains unknown; zero is an
explicit value. D&D additionally supports an explicit creature size and displays
base carrying and drag/lift/push capacities from current STR.
Source: [2024 Rules Glossary — Carrying Capacity](https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary#CarryingCapacity).
These values are advisory: special traits, magic, containers and movement penalties
are not implemented. Other systems do not reuse D&D capacity rules. No automatic
action restrictions are introduced, so existing deterministic replay is unchanged.
79 tests pass, including fractional/unknown/zero weights, all D&D sizes, invalid
metadata and SQLite/backup round-trip. Native UI smoke testing remains outstanding.

Implemented scope: character attributes, manually configured skills, situational modifiers,
deterministic checks, exact success probabilities, inventory counts and saved replay.
This is not a complete implementation of any tabletop game.

## Implemented rules

- D&D 2024: ability modifier, level 1–20 proficiency bonus, proficiency/expertise,
  advantage/disadvantage and their cancellation. Ability checks do not automatically
  succeed on 20 or fail on 1. A check can use a different attribute for a skill.
- GURPS 4e: final base skill level, effective skill penalties/bonuses, 3d6 roll-under,
  critical success at 3–4, 5 at skill 15+, 6 at 16+; critical failure at 18,
  17 at effective skill 15 or below, or a failure by 10+. Effective skill below 3
  has zero success probability; the current engine still records a failed attempt.
- Fuzion 5.01: attribute + skill + d10 or 3d6. A natural 10 adds one d10,
  natural 1 subtracts one d10; 18 adds 2d6 and 3 subtracts 2d6 in the 3d6 variant.
  Additional dice are rolled once, not recursively. These modify the result rather
  than guaranteeing success/failure. Equality with difficulty succeeds.
- FATAL 2004: skills use the truncated average of the declared subattribute SMs,
  plus invested SP, minus LC. At character creation, 5+ invested SP removes LC.
  Attribute checks retain the existing SM table. The existing natural <=6 failure
  interpretation is retained; the book's ability and skill wording is inconsistent.
- Custom d100: configured skill percentage replaces the attribute percentage;
  signed modifiers and difficulty adjust the target.

## Sources and discrepancies

- [D&D Free Rules 2024](https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game).
  Official [SRD 5.2.1 PDF](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)
  downloaded to `tmp/pdfs/dnd-srd-5.2.1.pdf` for reference.
- [GURPS Lite Fourth Edition](https://warehouse23.com/products/gurps-lite-fourth-edition)
  and [official FAQ](https://www.sjgames.com/gurps/faq/FAQ4-3.html).
  Direct PDF download returned HTTP 403; no unofficial Basic Set copy was downloaded.
- [R. Talsorian Fuzion 5.01 PDF](https://rtalsoriangames.com/wp-content/uploads/2013/01/fuzion1.pdf),
  local reference `tmp/pdfs/fuzion-5.01.pdf`.
- User-provided `fatal.pdf`, PDF pages 74–75 and 313–315. Page 314's example assigns
  SM +12 to 116, while page 75's table assigns +9 to the 115–120 band. The engine
  follows the table, including in skill averages. This discrepancy is not silently
  propagated into the implementation.

## Compatibility and remaining work

New character sheets have `mechanics.version = "2"`. Existing sheets without that
field use the original v1 formulas. Saves reject a mismatched ruleset version;
replay, narration and probability previews use the same rules implementation.
The AI can reference configured skills but cannot replace the host-owned sheet.

Not automated: combat, attacks/saves, damage, armor, encumbrance, classes, spells,
advantages/disadvantages as character traits, point budgets/default skills,
advancement, opposed contests and Fuzion's improved-circumstances retry restriction.
Skill ratings are manually entered; validation bounds are application limits,
not a claim about universal tabletop limits. FATAL skills currently represent the
starting sheet; progression and later LC reduction need a separate model.

Next implementation sequence: typed equipment and derived resources; system-specific
combat/contests with sourced boundary tests; advancement and character-point validation.
Each new save-affecting rule needs explicit versioning and replay coverage.

Validation: 77 automated tests pass, including v2 SQLite reopen, backup validation,
host-owned AI sheet protection and v1/v2 deterministic replay. Live AI generation
and native desktop interaction require separate smoke testing.
