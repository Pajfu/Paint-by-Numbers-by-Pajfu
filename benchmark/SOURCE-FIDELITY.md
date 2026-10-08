# Source-relative fidelity for remaining label blockers

2026-10-08, continuation of 9f353d4 on paintability-budget. No smoothing.

## Diagnosis

The frozen user-65 final map has four unresolved regions (22, 51, 16 and 17 pixels). Every neighboring paint was rejected by the palette-distance fidelity gate before geometry or feature preservation was checked. Two good candidates increase mean source LAB error by only 1.008 and 0.404 despite failing the semantic palette threshold of 24. Increasing the paint-distance threshold would conceal this mismatch rather than fix it.

## Policy

When prepared sourceRGB is available, the local fidelity gate measures positive source-error increase per changed pixel relative to BOTH its baseline paint and its current paint. Improvements cannot cancel deterioration. Each positive loss is normalized by the existing semantic24 / ordinary64 reference; the region's RMS must not exceed1. An additional absolute per-pixel loss ceiling64 prevents a tiny outlier being hidden by averaging. This changes a per-pixel palette gate to a region-level source-loss gate: it is an experimental perceptual policy, not mathematically equivalent or a claim of invisible edits.

Manual component locks, feature preservation, global palette budgets, full geometry validation, minimum font4.5pt and brush1mm remain unchanged. Legacy projects without RGB retain the old palette gate. Both early consolidation and final repair use the same policy. Smoothing remains a later stage; it must revalidate glyph fit and shared boundaries.

## Frozen-map result and visible tradeoff

Repair of the SAME saved final map:2611→2606 regions,4→0 unresolved,0 singleton/hard/whole-field blockers. Exactly106 of1048576 pixels changed (0.010109%). Full geometry and glyph checks accept the result. This does not measure the effect of the entire pipeline under the new policy.

Four local BEFORE/AFTER crops were inspected, not a large gallery. Small pink lip islands disappear. Eye shapes remain recognizable, but small light reflections disappear; visual approval of this change is pending. The previously accepted dog is a separate image and is not evidence that these eye changes are accepted.

`source-fidelity-summary.json` records the measurements. Private snapshots, reports and crops stay under ignored outputs. `remaining-fields.cjs` replays a private frozen final map with actual browser font metrics; optional PBN_PREVIEW=1 creates up to8 local crops. PBN_SNAPSHOT supplies the input, PBN_REPORT the output. Full-map snapshots can be saved by design-audit-browser with PBN_SAVE_FINAL=1. No private images or paths belong in Git.

## Tests

Full generation also completed on user-65 with matching prepared raster and semantic-mask hashes:2611→2606 fields,4→0 unresolved, no singleton/hard/whole-field blockers. ΔE8.285799→8.288237, semantic weightedΔE8.566297→8.571321, source-edge proxy0.558330→0.558010. Early consolidation523→48 blockers (462 merges), then final repair completes in4 passes. These metrics show a small fidelity cost, not a universal quality improvement. The106-pixel figure applies only to frozen-map repair, not this full-pipeline comparison.

New regressions cover false palette-distance rejection, positive losses not cancelling each other, an isolated high-contrast outlier, and manual locks. Full suite86 PASS. Browser/Worker and full-pipeline results are recorded in HANDOFF at the checkpoint.
