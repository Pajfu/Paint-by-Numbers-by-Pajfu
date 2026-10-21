// Only model runtimes are shared. Per-image predictions, masks, crops, palettes
// and generator state remain in the isolated order document.
function createDetectorPool(
  load,
  { idleMs = 90000, schedule = setTimeout, unschedule = clearTimeout } = {},
) {
  const models = new Map();
  let users = 0,
    timer = null;
  function clearIdle() {
    if (users) return;
    for (const entry of models.values()) {
      entry.retired = true;
      entry.promise.then(
        (model) => {
          try {
            model.close?.();
          } catch (_) {}
        },
        () => {},
      );
    }
    models.clear();
    timer = null;
  }
  function acquire() {
    users++;
    if (timer !== null) {
      unschedule(timer);
      timer = null;
    }
    let released = false;
    return {
      async get(kind) {
        if (released) throw Error("Detector lease has ended");
        if (!["face", "face-crop", "animal"].includes(kind))
          throw Error("Unknown detector");
        let entry = models.get(kind);
        if (!entry) {
          entry = { retired: false };
          entry.promise = Promise.resolve()
            .then(() => load(kind))
            .catch((error) => {
              if (models.get(kind) === entry) models.delete(kind);
              throw error;
            });
          models.set(kind, entry);
        }
        const model = await entry.promise;
        if (released || entry.retired) throw Error("Detector lease has ended");
        return model;
      },
      release() {
        if (released) return;
        released = true;
        users--;
        if (!users) timer = schedule(clearIdle, idleMs);
      },
    };
  }
  return { acquire, clearIdle };
}
function detectorOptions(kind, paths) {
  return kind === "animal"
    ? {
        baseOptions: { modelAssetPath: paths.animal },
        scoreThreshold: 0.35,
        maxResults: 12,
        runningMode: "IMAGE",
      }
    : {
        baseOptions: { modelAssetPath: paths.model },
        runningMode: "IMAGE",
        numFaces: 12,
        minFaceDetectionConfidence: kind === "face-crop" ? 0.5 : 0.3,
        minFacePresenceConfidence: kind === "face-crop" ? 0.5 : 0.3,
        minTrackingConfidence: 0.3,
      };
}
if (typeof module !== "undefined")
  module.exports = { createDetectorPool, detectorOptions };
