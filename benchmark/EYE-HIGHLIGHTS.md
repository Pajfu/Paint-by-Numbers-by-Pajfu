# Retaining eye reflections while fitting numbers

2026-10-08, after d961c5f. User accepted the lip simplification but rejected the loss of eye quality. The accepted dog remains a separate visual reference. No contour smoothing in this stage.

## Policy

A possible catchlight is a non-singleton region up to30mm², with at least half its pixels tagged iris/pupil (12/15), and at least75% of its shared boundary adjacent to paints at least12 LAB lightness units darker. These are conservative, experimental appearance heuristics, not anatomical recognition. Both tags matter: the two reported reflections had mostly iris pixels despite their maximum priority being pupil.

Local merge cannot erase such a reflection by replacing it with a paint12 lightness units darker. Other tonal merges, including the accepted lip changes, continue. A failed correction leaves a visible preview and truthful unresolved-label blocker; it never silently restores the highlight-erasing fallback.

For unreadable catchlights, the existing semantic growth routine gains a bounded label-repair mode. It tries actual glyph dimensions, both orientations and small offsets. A candidate may trim up to one quarter of the original region while expanding elsewhere. Tiny donor remnants can be merged with catchlight and anatomical anchors locked. This is a narrow local shape correction, not shared-contour smoothing or a general shape optimizer.

Every candidate requires full refreshed contours and label fit, no new hard microfields or singletons, no split donor, unchanged anatomical anchor colors, no previously readable field losing its number, manual component locks, and existing global budgets. Local changes remain bounded by12mm² and500 ΔE·mm²; budgets include both growth and donor cleanup. A donor's marginal brush warning is not a blocker: actual whole-field unpaintability and unresolved labels still reject it. Minimum font4.5pt, pad0.15mm and brush1mm are unchanged.

Identical candidate maps are deduplicated. Impossible microfield candidates are discarded before expensive contour/label refresh. This search can still be costly on complex photographs; no performance improvement is claimed.

## Measured frozen-map result

On the same pre-d961c5f user-65 final map:2611→2608 fields,4→0 missing numbers,0 singleton/hard/whole-field blockers. The two eye corrections change15 and4 pixels respectively. Total, including lips:92 of1048576 pixels (about0.00877%). Both highlights remain, now slightly larger/more regular. Four local crops were inspected; user approval is pending. This is NOT a full-pipeline changed-pixel measurement.

Compared with d961c5f, this deliberately preserves two visually important regions rather than optimizing region count or removing their contrast. It does not certify all eyes/animals or every resolution.

## Verification

Full generation from the photograph also returns2608 fields,0 unresolved,0singleton/hard/whole-field blockers and stopcomplete. Prepared raster and semantic-mask hashes match the baseline. ΔE8.288242 and semantic weightedΔE8.571352 are close to the previous highlight-erasing policy (8.288237/8.571321), illustrating why these global metrics cannot replace eye inspection. The92-pixel count describes frozen-map repair only. Full-pipeline provenance and metrics are in eye-highlight-summary.json.

91 unit tests pass, including catchlight retention, manual impasse, global budget, and excluding lips/dark pupils from this heuristic. Dedicated browser test checks actual glyph metrics, Worker buffer preservation, budget persistence and stable repeated preparation. Production/Worker/export tests pass; see HANDOFF for full-generation measurement at checkpoint.

Local crops and private snapshots remain ignored. `remaining-fields.cjs` records eye-repair attempts and can create a small comparison with PBN_PREVIEW=1. PBN_EYE_EXPERIMENT is diagnostic only; normal production uses the integrated correction, without that flag.
