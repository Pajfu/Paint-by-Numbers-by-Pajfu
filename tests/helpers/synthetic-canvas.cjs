// Geometry regressions use tiny physical canvases to keep native QA inexpensive.
// Register an honestly sized TEST-ONLY canvas instead of declaring a 6 cm map
// to be 45 cm. The production application receives no bypass or test flag.
module.exports = function installSyntheticCanvas() {
  globalThis.fixtureCanvas = (W, H, px) => {
    const key = `fixture-${W}-${H}-${px}`;
    SZ[key] = [W / px, H / px, W / px, H / px];
    if (![...$("size").options].some((o) => o.value === key))
      $("size").add(new Option(key, key));
    $("size").value = key;
    return key;
  };
};
