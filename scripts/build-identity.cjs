const crypto = require("node:crypto");
const digest = (value) =>
  crypto
    .createHash("sha256")
    .update(value.replace(/\r\n/g, "\n"))
    .digest("hex");
// Saved curves are only candidates: restore always reruns the current graph,
// crossing, label, manual-lock, tolerance and brush validation. Changes to the
// raster builder are represented by the exact regenerated adaptiveKey. A UI or
// project-envelope edit need not throw away valid candidates and repeat fitting.
const contourRevision = (bundle, adapter) =>
  digest("pbn-contour-candidate-v1\n" + bundle + "\n" + adapter);
module.exports = { digest, contourRevision };
