const { createHash } = require("node:crypto");
const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { files, model, modelDigest, forGraphics } = require("../app/whisper");

// Compare the whole folder of programs beside the app, so nothing left over
// from an earlier build can ship.
function verifyPrograms(root, arch = process.arch, digest = modelDigest) {
  const expected = files("linux", arch);
  const dir = join(root, "whisper");
  const found = existsSync(dir) ? readdirSync(dir) : [];
  const missing = expected.find((file) => !found.includes(file));
  if (missing)
    throw Error(
      `Missing whisper component ${missing}. Run npm run servers before packaging.`,
    );
  // A package can leave out the graphics build.
  const extra = found.find(
    (file) => ![...expected, forGraphics].includes(file),
  );
  if (extra) throw Error(`Unexpected file in whisper: ${extra}`);
  const data = readFileSync(join(dir, model));
  if (createHash("sha256").update(data).digest("hex") !== digest)
    throw Error("The packaged speech model does not match its checksum.");
}
module.exports = { verifyPrograms };
