// Pinned parent version + append-only writer. Never regenerate the edited map.
function createOrderEditPublisher(model, review, write, order, row, viewed) {
  let expected = {
      key: viewed.key,
      manifestHash: viewed.manifestHash,
      projectHash: viewed.manifest.artifacts.find(
        (a) => a.name === "projekt.pbn",
      ).sha256,
    },
    busy = false;
  async function publish(produce, check = () => {}) {
    if (busy) throw Error("Trwa już zapis tej poprawionej wersji.");
    busy = true;
    try {
      const current = await review.inspect(order, row, { check });
      if (
        !current.anchored ||
        current.key !== expected.key ||
        current.manifestHash !== expected.manifestHash
      )
        throw Error(
          "Wersja zamówienia zmieniła się od otwarcia edycji. Otwórz aktualny wynik ponownie.",
        );
      const previousRow = {
          ...row,
          source: structuredClone(row.source),
          settings: structuredClone(row.settings),
          crop: structuredClone(row.crop),
          result: structuredClone(row.result),
        },
        previousOrder = { ...order, items: [previousRow] },
        provenance = {
          kind: "manual-edit",
          parentVersion: row.result.files[0].split("/")[1],
          parentManifestSha256: current.manifestHash,
          parentProjectSha256: current.manifest.artifacts.find(
            (a) => a.name === "projekt.pbn",
          ).sha256,
        };
      // Inspect the immutable parent even while the writer stages the new marker.
      // The live row's own source/settings/result are independently guarded by write.
      const result = await write(model, order, row, produce, check, {
        savePreparation: false,
        provenance,
        beforeCommit: () =>
          review.inspect(previousOrder, previousRow, { check }),
      });
      expected = {
        key: review.key(row),
        manifestHash: row.result.manifestSha256,
        projectHash: result.projectSha256,
      };
      return result;
    } finally {
      busy = false;
    }
  }
  return {
    publish,
    origin: () => ({
      version: 1,
      kind: "draft",
      orderId: order.name,
      photo: row.name,
      ...(row.variant === "ai" ? { variant: "ai" } : {}),
      baseProjectSha256: expected.projectHash,
    }),
  };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createOrderEditPublisher };
