// One inventory for local runs and CI. Do not silently orphan a regression when
// adding/removing a runner. "all" excludes the explicit live model/network suite.
const fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process"),
  root = path.resolve(__dirname, ".."),
  suites = require("../tests/suites.json"),
  inventory = fs
    .readdirSync(path.join(root, "tests"))
    .filter((n) => n.endsWith(".cjs") && !n.endsWith(".test.cjs"))
    .sort(),
  registered = Object.values(suites).flat();
if (
  registered.some(
    (n) => typeof n !== "string" || !/^[a-z0-9-]+\.cjs$/.test(n),
  ) ||
  new Set(registered).size !== registered.length ||
  JSON.stringify([...registered].sort()) !== JSON.stringify(inventory)
) {
  console.error(
    "Invalid tests/suites.json: every browser runner must exist and belong to exactly one suite.",
  );
  process.exit(1);
}
const args = process.argv.slice(2),
  group = args[0] || "core";
if (
  (group !== "all" && !Object.hasOwn(suites, group)) ||
  args.length > 2 ||
  (args[1] && args[1] !== "--list")
) {
  console.error(
    "Usage: node scripts/test-browser.cjs core|extended|all|live [--list]",
  );
  process.exit(1);
}
const files =
  group === "all" ? [...suites.core, ...suites.extended] : suites[group];
if (args[1] === "--list") {
  console.log(JSON.stringify({ group, count: files.length, files }, null, 2));
  process.exit(0);
}
const started = performance.now();
for (const [i, file] of files.entries()) {
  console.log(`\n[${group} ${i + 1}/${files.length}] ${file}`);
  const at = performance.now(),
    result = spawnSync(process.execPath, [path.join(root, "tests", file)], {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    });
  if (result.error || result.status !== 0) {
    console.error(
      `FAILED ${file}: ${result.error?.message || result.signal || result.status}`,
    );
    process.exit(result.status || 1);
  }
  console.log(
    `PASS ${file} (${((performance.now() - at) / 1000).toFixed(1)} s)`,
  );
}
console.log(
  `\nPASS ${group}: ${files.length} suites in ${((performance.now() - started) / 1000).toFixed(1)} s`,
);
