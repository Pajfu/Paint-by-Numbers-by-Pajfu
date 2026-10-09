# Early region-aware reduction — bounded first step

Branch region-aware-segmentation, based on f8ebb73. Smoothing is unchanged.

## Scope

Picarta's pixel-mode base reducer previously skipped any field above minFacetPixels, regardless of width. The new advisory path considers ordinary fields (priority<3), above that area threshold but with small inscribed radius relative to the configured minimum font. This is a candidate hint, not actual glyph fitting or a hard brush-width rule. Compact small fields remain untouched. Actual digits, rotated 6/9 markers, polygon glyph fitting and brush QA still run later.

Only merge to ordinary adjacent regions when palette distance <=6, mean positive source-LAB error increase <=1 and mean removed source boundary contrast <=5. Source loss is measured against BOTH current paint and original quantization; positive changes cannot be cancelled by improvements. Automatic important components and manual components, including indirectly joined same-paint neighbors, are excluded. Whole changes are limited to 0.5% of image pixels (cumulative recoloring work), fields <=max(64,minFacetPixels*32) pixels. Thresholds are deliberately conservative experimental values, not paintability standards.

The path uses the existing live smallest-first graph and shared evaluateRegionChange objective for target ranking; source LAB computed for quantization is reused, not recomputed per pixel. Existing mandatory small-field reduction retains its policy. Stats earlyThinMerges/earlyThinPixels/earlyThinCandidates distinguish optional early merges from mandatory ones. Counts may include reconsideration across passes. regionAwareReduction:true enables this experimental path for A/B benchmarks; it is OFF by default after inconclusive results. No UI mode was added. Core callers without sourceLabs retain previous behavior; process supplies its prepared LAB. minFontPt is now passed into the engine from the UI.

This is not the whole architecture audit: initial quantization, base mandatory merge ranking, color refinement and confidence-aware semantics still need work. There is no certified label layout at this early stage, no promise of zero final blockers or global speedup.

## Verification

Synthetic tests cover a 1x20 field above threshold, comparison disabled, compact detail, source-edge/positive-loss rejection, semantic/manual preservation and pixel budget. Full unit suite and browser QA results are recorded at checkpoint. Full A/B runner: node benchmark/early-region-browser.cjs (defaults portraits-01,dogs-01,cats-01, Picarta1024, 30 colors, 45x55 cm, seed42, strong smoothing/0.4 mm). It compares prepared raster/semantic mask hashes, whole build+repair time, final fields/blockers, source/semantic-weighted Delta E and changed pixel fraction. Outputs/photos stay ignored. Timing of an initial cold detector vs warmed second run must not be presented as proof of speedup.

## Checkpoint decision

Portrait and dog finished with bit-identical final PNGs, zero final missing labels, 2802/4645 fields respectively. Advisory merges: zero on both, despite 276/384 considered candidates. Reduced total second-run times are not causal evidence (cold/warm detector, concurrent tests). Keep optional early reduction disabled by default. Cat run did not produce a completed result in the original attempt; retry is separate, never report missing results as passed. Aggregate: early-region-summary.json.

Safe consolidation optimization: validateBatch now reuses the exact refreshed facets of its saved/current maps for microfield checks, and reuses its diagnosis if no rollback occurred. Public microfieldMetrics still rebuilds facets after arbitrary external edits. This avoids two redundant component rebuilds per validated batch; it does not reduce iteration count or relax acceptance. Regression against f8ebb73 on a controlled multi-pass fixture: identical pixels, labels, accepted merges, passes and blockers, facets calls 15 -> 9. This call-count reduction is not a whole-image wall-time speedup percentage.

Approved next sequence: finish this experiment; optimize consolidation; implement and enforce an automatic field budget using canvas area and meaningful scene content (plus custom budget); unify region visual/label/geometry objective and feature preservation; calibrate on references; validate saved projects/exports. Default 100000 must eventually be replaced; no arbitrary universal 1500. The smart limit has NOT been implemented in this checkpoint. Smoothing deferred.

Final validation: 125 unit tests PASS, smoothing-browser PASS, paintability-worker PASS. Cat retry reached baseline final repair but was deliberately interrupted after several minutes; neither on/off comparison nor speed result is available for it. No photo evidence justifies enabling advisory early reduction by default. The test runner now has a 10-minute watchdog for future attempts.
Production-browser also PASS (1024/2000, refresh determinism, projects and export gate).

## Consolidation diagnosis reuse — next checkpoint

Within the synchronous consolidation pass, its diagnosis is now passed to private candidate/validation helpers rather than rescanned. Public repairBatch/validateBatch still compute fresh diagnoses; later passes compute a new one. Initial microfield QA reuses freshly refreshed facets, and final diagnosis is computed once. No global cache or altered merge/QA thresholds.

consolidateRegions returns timings: initializationMs (initial refresh/microfield setup), candidateMs, validationMs, featureRepairMs, totalMs. Total includes loop overhead/diagnosis/copy work not attributed to the named stages, so do not sum stages as the total. Browser/worker and CLI callers receive the same stats automatically.

Measured once after this change with benchmark/consolidation-timing.cjs: two warmups, seven alternating-order pairs, identical pixels and labels. Median synthetic consolidation 17.94 -> 12.23 ms against 8c143ee. This is a small controlled fixture, NOT an end-to-end photo speedup claim. Full samples and stage times: consolidation-timing-summary.json. No new photo gallery; early region experiment remains disabled.

Validation for diagnosis reuse: 125 unit tests PASS; worker parity/cancellation PASS. Benchmark runs are intentionally limited to this material optimization; no routine photo galleries or repeated measurements after cosmetic edits.
Production-browser PASS for the diagnosis-reuse change (1024/2000, deterministic refresh, projects, export gate).
