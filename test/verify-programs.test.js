const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { verifyPrograms } = require("../scripts/verify-programs");
const { files, forGraphics, model } = require("../app/whisper");
const { build } = require("../package.json");

const digest = createHash("sha256").update("model").digest("hex");
const expected = files("linux", "x64");

test("the package holds only the expected speech files", (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "opensky-programs-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = (name) => join(root, "whisper", name);
  const check = () => verifyPrograms(root, "x64", digest);
  assert.throws(check, /Missing whisper component/);
  fs.mkdirSync(join(root, "whisper"));
  for (const name of expected)
    fs.writeFileSync(file(name), name === model ? "model" : "fixture");
  check();
  // The graphics build is optional.
  fs.writeFileSync(file(forGraphics), "fixture");
  check();
  fs.writeFileSync(file("old-server"), "fixture");
  assert.throws(check, /Unexpected file in whisper: old-server/);
  fs.unlinkSync(file("old-server"));
  fs.unlinkSync(file(expected[0]));
  assert.throws(check, /Missing whisper component/);
  fs.writeFileSync(file(expected[0]), "fixture");
  fs.writeFileSync(file(model), "other");
  assert.throws(check, /does not match its checksum/);
});

test("every speech file has a package rule", () => {
  const { filter } = build.linux.extraResources.find(
    (rule) => rule.to === "whisper",
  );
  assert.deepEqual([...filter].sort(), [...expected, forGraphics].sort());
});
