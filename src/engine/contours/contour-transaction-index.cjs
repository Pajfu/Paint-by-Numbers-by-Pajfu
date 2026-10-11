// Private per-apply index. Fixed edge tree with persistent box refits; each
// edge has a lazy segment tree. Trials replace exactly one edge. Geometry is
// committed only after ALL graph/face/label checks succeed. Coordinates in mm.
const { bounds, apart } = require("./contour-spatial-index.cjs");
function union(boxes) {
  const box = { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
  for (const b of boxes)
    for (let k = 0; k < 2; k++) {
      box.lo[k] = Math.min(box.lo[k], b.lo[k]);
      box.hi[k] = Math.max(box.hi[k], b.hi[k]);
    }
  return box;
}
function tree(boxes, ids = boxes.map((_, i) => i), paths = null, path = []) {
  const box = union(ids.map((i) => boxes[i]));
  if (ids.length <= 8) {
    if (paths) for (const id of ids) paths[id] = path;
    return { box, ids };
  }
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
    left: tree(boxes, ids.slice(0, mid), paths, [...path, "left"]),
    right: tree(boxes, ids.slice(mid), paths, [...path, "right"]),
  };
}
function create(edges, stats = {}) {
  if (!edges.length || new Set(edges.map((e) => e.id)).size !== edges.length)
    throw Error("Invalid transaction index edges");
  const add = (stats, key) => (stats[key] = (stats[key] || 0) + 1);
  const record = (edge) => {
    if (!edge.segments.length) throw Error("Empty indexed edge");
    const boxes = edge.segments.map((s) => bounds(s.points));
    if (boxes.some((b) => [...b.lo, ...b.hi].some((x) => !Number.isFinite(x))))
      throw Error("Invalid indexed bounds");
    return { edge, boxes, box: union(boxes), tree: null };
  };
  const order = new Map(edges.map((e, i) => [e.id, i])),
    records = edges.map(record),
    paths = [];
  let root = tree(
      records.map((r) => r.box),
      undefined,
      paths,
    ),
    version = 0;
  add(stats, "transactionIndexBuilds");
  function trial(edge, stats = {}) {
    const id = order.get(edge.id);
    if (id === undefined) throw Error("Unknown indexed edge");
    const replacement = record(edge),
      originalVersion = version;
    let closed = false;
    const get = (i) => (i === id ? replacement : records[i]);
    function refit(node, depth = 0) {
      if (node.ids)
        return { ids: node.ids, box: union(node.ids.map((i) => get(i).box)) };
      const side = paths[id][depth],
        changed = refit(node[side], depth + 1);
      const next = { ...node, [side]: changed };
      next.box = union([next.left.box, next.right.box]);
      return next;
    }
    const nextRoot = refit(root);
    add(stats, "transactionRefits");
    const offsets = [];
    let length = 0;
    for (let i = 0; i < records.length; i++) {
      offsets[i] = length;
      length += get(i).boxes.length;
    }
    const active = () => {
      if (closed || version !== originalVersion)
        throw Error("Stale index trial");
    };
    function* pairs(stats = {}) {
      active();
      const found = [];
      for (let i = 0; i < replacement.boxes.length; i++) {
        const box = replacement.boxes[i],
          globalI = offsets[id] + i;
        add(stats, "indexedQueries");
        add(stats, "transactionQueries");
        function querySegments(record, edgeId) {
          if (!record.tree) {
            record.tree = tree(record.boxes);
            add(stats, "transactionSegmentTreeBuilds");
          }
          function visit(node) {
            add(stats, "boxNodesVisited");
            if (apart(box, node.box)) return;
            if (node.ids) {
              for (const j of node.ids)
                if ((edgeId !== id || j > i) && !apart(box, record.boxes[j])) {
                  const globalJ = offsets[edgeId] + j;
                  found.push(
                    globalI < globalJ ? [globalI, globalJ] : [globalJ, globalI],
                  );
                }
            } else {
              visit(node.left);
              visit(node.right);
            }
          }
          visit(record.tree);
        }
        function visit(node) {
          add(stats, "boxNodesVisited");
          if (apart(box, node.box)) return;
          if (node.ids) {
            for (const edgeId of node.ids) {
              const record = get(edgeId);
              if (!apart(box, record.box)) querySegments(record, edgeId);
            }
          } else {
            visit(node.left);
            visit(node.right);
          }
        }
        visit(nextRoot);
      }
      // Segment counts may change, so offsets are recomputed for this trial.
      // Match the flat reference's current numeric order, including earlier
      // unchanged pieces; same-edge pairs appear once, never duplicated.
      for (const pair of found.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
        active();
        yield pair;
      }
    }
    return {
      pairs,
      length,
      // Resolve only the pieces requested by collision QA. Offsets describe
      // THIS trial, so earlier count changes and rejected trials cannot leave
      // a stale flat array. The owning guard never exposes this private index.
      piece(globalIndex) {
        active();
        if (
          !Number.isInteger(globalIndex) ||
          globalIndex < 0 ||
          globalIndex >= length
        )
          throw Error("Invalid indexed piece");
        let lo = 0,
          hi = offsets.length;
        while (lo + 1 < hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (offsets[mid] <= globalIndex) lo = mid;
          else hi = mid;
        }
        const edge = get(lo).edge,
          index = globalIndex - offsets[lo];
        return { edge, s: edge.segments[index], index };
      },
      commit() {
        active();
        records[id] = replacement;
        root = nextRoot;
        version++;
        closed = true;
      },
    };
  }
  return { trial };
}
module.exports = { create };
