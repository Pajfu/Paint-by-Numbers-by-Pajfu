// Disjoint closed fields with labels, for graph safety/performance comparisons.
function grid(count = 64) {
  const nodes = [],
    edges = [],
    faces = [];
  for (let i = 0; i < count; i++) {
    const x = (i % 16) * 10,
      y = Math.floor(i / 16) * 10;
    const points = [
      [x, y],
      [x + 6, y],
      [x + 6, y + 6],
      [x, y + 6],
      [x, y],
    ];
    nodes.push({ id: i, point: points[0] });
    edges.push({
      id: i,
      from: i,
      to: i,
      segments: points
        .slice(1)
        .map((p, j) => ({ type: "L", points: [points[j], p] })),
    });
    faces.push({
      id: i,
      rings: [[{ id: i }]],
      labels: [
        {
          polygon: [
            [x + 2, y + 2],
            [x + 4, y + 2],
            [x + 4, y + 4],
            [x + 2, y + 4],
          ],
        },
      ],
    });
  }
  return { nodes, edges, faces };
}
module.exports = { grid };
