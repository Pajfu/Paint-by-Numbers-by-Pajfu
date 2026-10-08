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
