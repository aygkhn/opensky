// This fork is for Linux. The daily merge runs this on a copy of the original
// project first, so files for Mac and Windows don't come back with new work.
const fs = require("node:fs");
const { dirname, join, relative } = require("node:path");

const removed = [
  /^\.github\/ISSUE_TEMPLATE\/bug-(macos|windows)\.yml$/,
  /^\.github\/workflows\/(windows-[\w-]+|verify-downloads)\.yml$/,
  /^app\/controls\/(mac|window-mac|worker|windows|windows-helper)\.(js|cs)$/,
  /^app\/windows-apps\.js$/,
  /^packaging\/entitlements\.mac\.plist$/,
  /^scripts\/((check-|verify-)?mac-[\w-]+|verify-mac|windows-[\w-]+|verify-windows|test-windows-[\w-]+|test-release|llama|check-llama)\.(js|sh|swift|ps1)$/,
  /^test\/(mac-[\w-]+|windows-[\w-]+)\.test\.js$/,
  /^test\/verify-windows\.ps1$/,
];
const isRemoved = (file) => removed.some((rule) => rule.test(file));

function packageFile(text) {
  const data = JSON.parse(text);
  const { scripts, build } = data;
  scripts.pack =
    "npm run servers && electron-builder --dir --config.appId=app.opensky.desktop.dev";
  scripts.servers = "node scripts/whisper.js";
  for (const name of ["servers:arm64", "test:llama", "verify:mac"])
    delete scripts[name];
  for (const name of ["mac", "win", "toolsets", "nsis"]) delete build[name];
  return JSON.stringify(data, null, 2) + "\n";
}

// Keep the words of a link whose file is gone.
function unlink(text, file) {
  return text.replace(
    /(?<!!)\[([^\]\n]+)\]\(([^)#:\s]+)(?:#[^)\s]*)?\)/g,
    (link, words, target) =>
      isRemoved(join(dirname(file), target)) ? words : link,
  );
}

function linuxOnly(root) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if ([".git", "node_modules", "vendor", "dist"].includes(entry.name))
        continue;
      const path = join(dir, entry.name);
      const file = relative(root, path);
      if (entry.isDirectory()) walk(path);
      // Never follow a link out of the copy.
      else if (isRemoved(file)) fs.rmSync(path);
      else if (entry.isFile() && /\.md$|^package\.json$/.test(file)) {
        const before = fs.readFileSync(path, "utf8");
        const after = file.endsWith(".md")
          ? unlink(before, file)
          : packageFile(before);
        if (after !== before) fs.writeFileSync(path, after);
      }
    }
  };
  walk(root);
  // The driver for Mac and Windows only says that this fork has none.
  fs.copyFileSync(
    join(__dirname, "../app/native.js"),
    join(root, "app/native.js"),
  );
}

module.exports = { isRemoved, packageFile, unlink, linuxOnly };
if (require.main === module) {
  if (!process.argv[2]) throw Error("Give the folder of the copy.");
  linuxOnly(process.argv[2]);
}
