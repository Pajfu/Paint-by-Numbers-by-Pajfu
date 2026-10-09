# Scene/canvas field budget — 2026-10-09

The application now defaults to an enforced automatic field budget. Advanced settings also allow a custom integer limit (1–10000). The internal 100000 guard is only an intermediate segmentation safeguard, not the final UI limit. Existing saved maps without budget metadata retain their prior behavior; regenerating uses the selected budget.

## Budget version 1

Physical canvas area in dm² is multiplied by a density:

`60 + 18 × structure + min(16, 4 × max(0, subjects − 1)) + min(10, 50 × importantFraction)`.

The result is rounded to 50 fields, bounded to 200–6000. Structure measures LAB contrast between source blocks about 5 mm wide, so individual noisy pixels do not directly buy more fields. Subjects are detected faces plus animals; importantFraction is the fraction of semantic-priority pixels ≥3. Detection remains heuristic, not a reliable semantic count. At zero structure/extra subjects/detail, 45×55 yields 1500, 45×65 yields 1750; complex scenes receive more. These coefficients are initial calibration, not a physical standard or proof of an optimal count.

## Reduction and safeguards

The budget pass runs after semantic noise/microfield cleanup, before label consolidation and final repair. It uses a live region graph and prioritizes low-cost regions by area, neighbor contrast and semantic priority. Candidate neighbors are scored by positive source-error increase, removed source-boundary contrast, shared boundary and union compactness. Source improvements cannot cancel losses. Existing semantic feature anchors and manual locks remain enforced, including indirect connections to locked fields.

Bounded loss: palette ΔE ≤12 for important /24 ordinary sources; positive mean source loss ≤3 /8; cumulative source loss ≤0.8 per image pixel; cumulative recoloring work ≤20% of image pixels (repeat recoloring is counted again). These are additional budget-pass limits; later repair has its own existing limits. The reducer may stop above target. The UI explicitly reports that conflict and blocks production export instead of claiming success or damaging a protected feature. Preview and project saving remain available. A larger custom budget requires regeneration.

Full glyph and brush checks still run after budget reduction; no lowered font or brush threshold. The pass is a bounded greedy heuristic, not a global optimum. Manual locking can make a requested limit impossible. Strong contour smoothing/0.4 mm, palette and requested color count are unchanged.

## Validation and reproduction

Unit tests cover physical scale, canvas/subject response, pixel noise, custom validation, manual locks, attainable/impossible budgets and rejection of source-matching contrasting details. Browser tests cover defaults, export conflict, project round-trip and old maps. Production and export suites cover generation and saved outputs.

Compact real-image measurements are in `field-budget-summary.json`; private/local rendered comparisons remain ignored under `outputs/field-budget-*`. Use `PBN_EXPERIMENT=budget`, `PBN_IDS`, `PBN_CANVAS` (45x55 or 45x65), `PBN_OUTPUT_TAG`, then `node benchmark/early-region-browser.cjs`. Baseline disables only the new budget; seed 42, 30 colors, Picarta standard, strong smoothing/0.4 mm remain fixed. Input and semantic mask hashes must match between variants.

Recorded build and repair timings include the actual pipeline. Core and consolidation timings are nested parts of build, not additional durations. Single sequential before/after runs include cold/warm effects and machine load; they do not establish a repeatable speedup. The known early region experiment remains disabled.

This checkpoint completes the automatic/custom budget mechanism and initial visual calibration. Broader perceptual calibration, detector confidence and final anatomical QA remain future work. Do not describe two reference comparisons as validation of every image or completion of the entire historical audit.

Calibration decision: the initial base density 44 proposed 1250 for dogs-01, but safe reduction and repair stopped at 1611. Raising base density to 60 leaves room for meaningful contrast without relaxing any loss/protection gate. This is a deliberately more conservative starting budget; it is not tuned to claim the smallest possible count.

## Final measured examples

| Input | Canvas cm | Fields before → after | Final automatic limit | Missing numbers | Mean LAB ΔE before → after |
|---|---|---|---|---|---|
| dogs-01 (person with dog) | 45×55 | 4645 → 1611 | 1650 | 0 → 0 | 10.2499 → 10.5419 |
| portraits-01 | 45×65 | 3287 → 1726 | 2000 | 0 → 0 | 9.0199 → 9.0952 |

Both final maps satisfy their budgets and have zero label/production-problem blockers. Visual inspection of full images: strongest simplification is ground/background texture in dogs-01 and skin texture in portraits-01. Main silhouettes and portrait eyes/brows/mouth remain recognizable; this is agent inspection, not user approval or a print test. Dogs-01 returned no semantic subjects/mask in the animals-mode benchmark, so it does not validate semantic protection; the portrait returned one face and about 10.3% important pixels. Portrait semantic-weighted ΔE 8.2255 → 8.2871.

Observed total build+repair times: dog 68.06 → 34.07 s, portrait 104.25 → 46.60 s. Stage timings and initial lower-budget trial are retained in JSON. Do not claim a controlled speedup from these single runs. Rendered changed-pixel fractions (20.25%, 8.60%) include contour rendering and are not the raw recoloring budget.

Checks: 130 unit tests, production-browser, paintability-worker, exports, and field-budget-browser passed.
