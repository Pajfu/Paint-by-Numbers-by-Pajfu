// Private index of an owned closed ring. A y-interval broad phase supplies
// every possible distance contact AND ray crossing; exact predicates stay
// in the graph validator. No curve approximation or acceptance threshold.
function create(ring) {
  const boxes = ring.slice(1).map((p, i) => ({
    lo: Math.min(ring[i][1], p[1]),
    hi: Math.max(ring[i][1], p[1]),
    id: i + 1,
  }));
  function build(items) {
    let lo = Infinity,
      hi = -Infinity;
    for (const b of items) {
      lo = Math.min(lo, b.lo);
      hi = Math.max(hi, b.hi);
    }
    if (items.length <= 8) return { lo, hi, items };
    items.sort((a, b) => a.lo + a.hi - (b.lo + b.hi) || a.id - b.id);
    const mid = Math.floor(items.length / 2);
    return {
      lo,
      hi,
      left: build(items.slice(0, mid)),
      right: build(items.slice(mid)),
    };
  }
  const root = build(boxes);
  return (y, limit) => {
    const ids = [];
    function query(node) {
      // Keep subtraction/addition order identical to the reference boxes.
      // Equality is included, so EPS/flattening-buffer contacts never vanish.
      if (y < node.lo - limit || y > node.hi + limit) return;
      if (node.items) {
        for (const b of node.items)
          if (!(y < b.lo - limit || y > b.hi + limit)) ids.push(b.id);
      } else {
        query(node.left);
        query(node.right);
      }
    }
    query(root);
    return ids.sort((a, b) => a - b);
  };
}
module.exports = { create };
