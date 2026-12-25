const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { verifySources, verifyReleaseIdentity } = require("./verify-sources");
const { verifyPrograms } = require("./verify-programs");
module.exports = async ({ appOutDir, electronPlatformName, packager }) => {
  if (electronPlatformName !== "linux")
    throw Error("This version of Opensky is packaged for Linux only.");
  verifyResources(join(appOutDir, "resources"), packager.projectDir);
};

// Recheck what was downloaded using the same checks as the build hook.
if (require.main === module) {
  const [root, tag] = process.argv.slice(2);
  verifyReleaseIdentity(
    join(root, "app.asar"),
    require("../package.json"),
    tag,
  );
  verifyResources(root, join(__dirname, ".."));
  console.log(
    "Packaged app code, assets and entry point match the release checkout.",
  );
}

function verifyResources(root, projectDir) {
  const entries = verifySources(join(root, "app.asar"), projectDir, [
    "assets/icon.png",
    "packaging/omarchy/opensky.lua",
  ]);
  const extra = entries.find(
    (s) => !/^\/(app|assets|node_modules|package\.json)(\/|$)/.test(s),
  );
  if (extra || !entries.includes("/app/main.js"))
    throw Error(
      "Unexpected package contents: " + (extra || "missing app/main.js"),
    );
  const buildTool = entries.find((s) =>
    /\/node_modules\/(?:@electron\/asar|electron-builder|electron-winstaller|glob)\/package\.json$/.test(
      s,
    ),
  );
  if (buildTool)
    throw Error("Unexpected build dependency in app: " + buildTool);
  for (const file of [
    "/app/bar-bounds.js",
    "/app/gateway-url.js",
    "/app/chat-stream.js",
    "/app/controls/review-preload.js",
    "/app/controls/review.html",
    "/app/controls/review.css",
    "/app/setup.html",
    "/app/setup-preload.js",
    "/app/helper.html",
    "/app/coach.html",
    "/app/menu.html",
    "/app/menu-preload.js",
    "/app/tokens.css",
    "/app/controls/linux.js",
    "/app/label-worker.js",
    "/node_modules/tesseract-wasm/dist/tesseract-core.wasm",
    "/node_modules/tesseract-wasm/dist/tesseract-core-fallback.wasm",
    "/node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  ]) {
    if (!entries.includes(file))
      throw Error("Missing application file: " + file);
  }
  for (const name of [
    "gnome-portal.py",
    "pipewire.py",
    "startup-token.py",
    "press-control.py",
  ])
    if (!existsSync(join(root, "app.asar.unpacked", "app", name)))
      throw Error(
        "The GNOME desktop portal helper must be available to Python.",
      );
  // Voice must work on a computer with nothing else installed.
  verifyPrograms(root);
}
