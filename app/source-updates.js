// Updates for a copy that scripts/install-linux.sh built. The original
// project's downloads would replace what this fork adds, so a new version is
// built from the fork's own source, in the folder it was installed from.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { Updates } = require("./updates");

function readSource(folder = process.resourcesPath) {
  try {
    const source = JSON.parse(
      fs.readFileSync(path.join(folder, "source.json"), "utf8"),
    );
    const valid =
      /^[0-9a-f]{40}$/.test(source.commit) &&
      /^[\w-]+\/[\w-][\w.-]*$/.test(source.repository) &&
      path.isAbsolute(source.folder);
    return valid ? source : null;
  } catch {
    return null;
  }
}

function runInstaller(folder, args, options) {
  return spawn(
    "nice",
    ["bash", path.join(folder, "scripts/install-linux.sh"), ...args],
    { stdio: "ignore", ...options },
  );
}

class SourceUpdates extends Updates {
  constructor({ source, run = runInstaller, pid = process.pid, ...options }) {
    super({ ...options, installs: () => true });
    Object.assign(this, { source, run, pid });
    this.updater = {
      // Opensky has to be closed before its files are swapped.
      quitAndInstall: () => {
        this.run(this.source.folder, ["--swap", String(this.pid)], {
          detached: true,
        })
          .on("error", () => {})
          .unref();
        this.app.quit();
      },
    };
  }
  async latest() {
    const { repository, commit } = this.source;
    const response = await this.request(
      `https://api.github.com/repos/${repository}/compare/${commit}...main`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "Opensky-update-check",
        },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      },
    );
    // Built from a commit that was never pushed.
    if (response.status === 404) return;
    if (!response.ok) throw Error("Cannot reach GitHub.");
    const { status, ahead_by: ahead } = await response.json();
    if (status !== "ahead" || !Number.isSafeInteger(ahead)) return;
    return { version: this.current + "+" + ahead, automatic: true };
  }
  // Building takes minutes of processor time, so only a person starts it.
  canInstall(update) {
    return !this.quiet && super.canInstall(update);
  }
  page(update = this.offer) {
    if (update) return this.check();
    return this.shell.openExternal(
      "https://github.com/" + this.source.repository,
    );
  }
  async download(update) {
    this.getting = update.version;
    this.progress(
      this.tr("Getting Opensky {version}", { version: update.version }),
    );
    await new Promise((resolve, reject) => {
      this.run(this.source.folder, ["--prepare"], { timeout: 45 * 60 * 1000 })
        .on("error", reject)
        .on("exit", (code) =>
          code === 0 ? resolve() : reject(Error("The update did not build.")),
        );
    });
    this.progress("");
  }
}

module.exports = { SourceUpdates, readSource };
