## 2026-10-09 — experimental long-run option

Added “Dłuższe odcinki — testowe” (long), leaving strong / 0.4 mm as defaults. It filters shared raw chains with a nine-point triangular window, twice, with displacement clamped against the ORIGINAL coordinates on both passes. This is a bounded polyline filter, not an unrestricted spline fit. The same cap as strong applies: 0.44 px per coordinate, Euclidean <=0.44 sqrt(2) px and <= tolerance. Raw junctions/exterior, manual components and priority>=9 remain protected. Corners with straight three-pixel arms are anchored; this is a heuristic and may retain texture corners. Closed-loop seams remain fixed.

Existing narrow-field locks and exact glyph placement remain active. Long mode compares against the established strong geometry and preserves the identity of every previously readable label, not merely the missing-label count. Failed retries retain the strong baseline. This adds geometry/QA work and may be slower. Raster brush warnings are unchanged: no claim of complete vector neck/accessibility validation.

Verification: 117 unit tests passed, including long-mode partition, crossings, manual/semantic locks, endpoints, zero tolerance and a 3:1 staircase regression; browser smoothing/project roundtrip, production-browser, worker, number-indicator browser and exports (PNG/PDF) passed. On the synthetic staircase, summed second differences fell from 27.49 (strong) to 0.154 (long); this is not a photographic quality score.

One private Picarta22 fixed-map comparison at 0.4 mm, after completing repair in strong mode: 2543 fields before/after, zero missing/new missing labels, zero changed raster pixels, 142 fields locked for brush/labels; contour points 148667 -> 148264. A single local crop was inspected, no large gallery. Earlier probe changed tolerance AFTER repair and therefore compared unfinished maps; final runner sets tolerance/mode BEFORE repair. Shape and number repairs needed for the current 6/9 rules are outside the measured smoothing-only change.

Reproduce: PBN_BASELINE=strong, PBN_SMOOTHING=long, PBN_TOLERANCE=0.4, PBN_OUTPUT_TAG=smoothing-long, PBN_SNAPSHOT=<private map>, node benchmark/smoothing-browser.cjs. Aggregate: smoothing-long-summary.json. Visual user acceptance remains pending; corners and protected regions may still show steps.

Default update 2026-10-09: user requested strong smoothing and 0.4 mm contour tolerance for new sessions. Saved projects retain their own settings; legacy project fallback remains off. This supersedes earlier default-off notes below.

## Update 2026-10-09 — selectable strength

User requested stronger smoothing and a collapsed palette on startup. The selector now offers off / gentle / medium / strong. The same single-pass shared-chain filter uses coefficients 0.24 / 0.34 / 0.44, capped by contour tolerance divided by sqrt(2). Maximum coordinate displacement remains below half a grid cell; Euclidean bounds are approximately 0.34 / 0.48 / 0.63 px. Junctions stay fixed. Higher settings can coincide when contour tolerance is the limiting factor.

The narrow-field guard uses the selected displacement, and every mode retains the existing real-glyph fallback, manual locks and important-feature guards. Projects retain the mode; legacy projects remain off. The color list starts collapsed and can be expanded normally.

Validation: full unit suite passed (106 tests), then two additional medium/strong segment-crossing regressions passed with the 15-test smoothing suite. Browser test passed for all three strengths: selector interaction, readable glyphs, project roundtrip, legacy geometry and collapsed palette. No new photo gallery. Exact vector brush-accessibility validation and visual approval of the stronger levels remain outstanding.

---

# Shared contour smoothing — first bounded implementation

2026-10-08, branch shared-contour-smoothing from2da96fe, explicitly requested by user.

## Scope

Advanced controls offer the old contour (default) and experimental gentle smoothing. This first stage filters shared grid chains once using immutable neighboring vertices. Each coordinate moves at most0.24px, Euclidean displacement at most0.24√2px and no greater than the selected contour tolerance. This reduces staircase oscillation; it is not an unrestricted spline fit or repeated blurring. Quantized pixels, paints and field membership are not edited by smoothing.

The same chain is used in both neighboring polygon paths with opposite directions. Junctions, external borders, manual components and regions with priority≥9 retain their old contour. Narrow regions within the displacement allowance of the brush diameter are also locked. Existing priority heuristics are not an anatomical proof; no new detector was introduced.

Renderer, SVG and printable views use the resulting polygon geometry. Stored projects retain the selected smoothing mode; old projects default to the old contour. The CLI currently retains its original contour behavior (no smoothing setting wired there).

## QA

rf first builds the baseline geometry and real measured glyphs. It then tries smoothed geometry and rechecks every label. Regions losing a previously fitted number are locked to their old shared chains and retried (up to4 attempts); failure falls back to the entire baseline. This is a bounded geometry-only fallback, not a smaller font or relaxed label margin.

Brush coverage remains a raster approximation, not a new exact vector-brush solver. Keeping narrow fields unchanged is a conservative guard; it does not validate every altered thin tail/neck physically. Existing partial brush warnings remain visible. Full anatomical contour evaluation and real print assessment are still outstanding.

## Verification

97unitPASS including shared partition coverage, holes/dense junctions, fixed endpoints/exterior, manual protection, priority eye contours, zero tolerance and unchanged raster. Browser smoothing test validates real glyphs and project geometry roundtrip, plus old-project compatibility. Production-browser, Worker and exports tests passed; no new large gallery was made.

One real check on Picarta22: first prepare the frozen map with the accepted repair, then compare off/gentle without further map edits. Both have2553fields and0unresolved; changedPixels0.60regions retain old contours for label/brush safety. Point count143730→149565 (about4.1% increase). A single local comparison was inspected. This is not a full new-generation benchmark or proof for every photograph. User visual acceptance of the strength is pending.

Private image/snapshot files stay under ignored outputs; aggregate result is smoothing-summary.json. Reproduce with PBN_SNAPSHOT pointing to a private final-map snapshot and node benchmark/smoothing-browser.cjs. The script first completes production repair, then compares only geometry on that fixed map.

## Next

User visual review of gentle mode before stronger smoothing. Assess actual-size templates and important animal/human contours. If stronger displacement is requested, add explicit topology/collision and vector-width validation rather than simply raising the bound. Closed-loop start seams currently stay fixed as a conservative choice. The full original architecture audit remains unfinished.
