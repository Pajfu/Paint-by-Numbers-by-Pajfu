// Conservative BVH over control-point boxes, which enclose entire Bezier curves.
// Same strict gap predicate/epsilon as the narrow-phase axis test.
const EPS = 1e-9;
const bounds = (points) => ({
  lo: [0, 1].map((k) => Math.min(...points.map((p) => p[k]))),
  hi: [0, 1].map((k) => Math.max(...points.map((p) => p[k]))),
});
const apart = (a, b) =>
  [0, 1].some((k) => a.hi[k] < b.lo[k] - EPS || b.hi[k] < a.lo[k] - EPS);
function* pairs(pieces, stats = {}, focus = null) {
  if (
    focus !== null &&
    (!(focus instanceof Set) ||
      [...focus].some(
        (i) => !Number.isInteger(i) || i < 0 || i >= pieces.length,
      ))
  )
    throw Error("Invalid focused segment indices");
  if (focus?.size === 0) return;
  const boxes = pieces.map((p) => bounds(p.s.points));
  const add = (k) => (stats[k] = (stats[k] || 0) + 1);
  function build(ids) {
    // A full image can contain more segments than the JS argument limit.
    // Reduce bounds without spreading the entire node into Math.min/max.
    const box = { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
    for (const i of ids)
      for (let k = 0; k < 2; k++) {
        box.lo[k] = Math.min(box.lo[k], boxes[i].lo[k]);
        box.hi[k] = Math.max(box.hi[k], boxes[i].hi[k]);
      }
    if (ids.length <= 8) return { box, ids };
    const axis = box.hi[0] - box.lo[0] >= box.hi[1] - box.lo[1] ? 0 : 1;
    ids.sort(
      (a, b) =>
        boxes[a].lo[axis] +
          boxes[a].hi[axis] -
          (boxes[b].lo[axis] + boxes[b].hi[axis]) || a - b,
    );
    const mid = Math.floor(ids.length / 2);
    return {
      box,
      left: build(ids.slice(0, mid)),
      right: build(ids.slice(mid)),
    };
  }
  if (!pieces.length) return;
  const root = build(boxes.map((_, i) => i));
  const focusedPairs = [];
  for (const i of focus || boxes.keys()) {
    add("indexedQueries");
    const found = [];
    function query(node) {
      add("boxNodesVisited");
      if (apart(boxes[i], node.box)) return;
      if (node.ids) {
        for (const j of node.ids)
          // A changed piece must also query unchanged pieces with smaller
          // indices. Emit changed/changed pairs once, from their lower index.
          if (
            (focus ? j !== i && (j > i || !focus.has(j)) : j > i) &&
            !apart(boxes[i], boxes[j])
          )
            found.push(j);
      } else {
        query(node.left);
        query(node.right);
      }
    }
    query(root);
    // Preserve exhaustive traversal order, including the first reported rejection.
    for (const j of found.sort((a, b) => a - b)) {
      if (focus) focusedPairs.push(i < j ? [i, j] : [j, i]);
      else yield [i, j];
    }
  }
  // Identical order to full indexed enumeration followed by a focus filter:
  // preserve which rejection is reported first, independently of Set order.
  if (focus) yield* focusedPairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
module.exports = { pairs, bounds, apart };
