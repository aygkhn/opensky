const childProcess = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { existsSync, statSync } = require("node:fs");
const { createServer } = require("node:net");
const { availableParallelism, loadavg } = require("node:os");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { wave } = require("./speech");

// scripts/whisper.js builds these files for the installer.
const model = "ggml-base-q5_1.bin";
const modelDigest =
  "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898";
// Slower, but it hears languages such as Turkish much better. On Linux,
// scripts/install-linux.sh --better-voice puts it in Opensky's data folder.
const betterModel = {
  file: "ggml-small-q5_1.bin",
  size: 190085487,
  digest: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
};
// The server's threads wait for each other. On a busy computer, four of them
// take more than twice as long as one, so only use processors that are free.
function freeThreads(count = availableParallelism(), busy = loadavg()[0]) {
  return Math.max(1, Math.min(4, Math.floor(count - busy)));
}
function programs(platform, arch = process.arch) {
  if (platform !== "win32") return ["whisper-server"];
  return arch === "arm64"
    ? ["whisper-server.exe"]
    : ["whisper-server.exe", "whisper-server-compat.exe"];
}
// What the x64 package calls the same program built for Windows on ARM.
const forArm = (program) => program.replace(/\.exe$/, "-arm64.exe");
// The same program for the graphics chip on Linux. A package can leave it out.
const forGraphics = "whisper-server-vulkan";
const files = (platform, arch) => [
  ...programs(platform, arch),
  model,
  "LICENSE",
];
const illegalInstruction = 0xc000001d;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Runs a packaged server for as long as Opensky is open. It starts on first
// use, and a later request restarts it if it has stopped.
class PackagedServer {
  constructor(
    dir,
    {
      platform = process.platform,
      arch = process.arch,
      list = programs(platform, arch),
      spawn = childProcess.spawn,
      request = fetch,
      timeout = 60000,
      // Windows on ARM is running the x64 app.
      translated = false,
    } = {},
  ) {
    Object.assign(this, { dir, platform, arch, spawn, request, timeout });
    // It would run these programs too, but several times slower than its own.
    const own = forArm(list[0]);
    this.programs =
      translated && existsSync(join(dir, own)) ? [own, ...list] : list;
  }
  // The folder it runs in.
  folder() {
    return this.dir;
  }
  // Resolves to the address of a server that has already proved it works.
  start() {
    if (this.closed) return Promise.reject(Error("Opensky is closing."));
    if (this.url) return Promise.resolve(this.url);
    this.starting ??= this.launch().finally(() => (this.starting = null));
    return this.starting;
  }
  async launch() {
    let failure;
    for (let attempt = 0; attempt < 3 && !this.closed; attempt++) {
      try {
        return await this.open(this.programs[0]);
      } catch (error) {
        failure = error;
        // No driver, no usable graphics chip, or one that crashed.
        if (this.programs[0] === forGraphics)
          this.programs = [this.programs[1]];
        // This PC can't run the faster build. Stay on the compatible one.
        else if (error.code === illegalInstruction && this.programs.length > 1)
          this.programs = this.programs.slice(1);
        // It already had a full minute. Don't keep someone waiting for three.
        if (error.name === "TimeoutError") break;
      }
    }
    throw failure ?? Error("Opensky is closing.");
  }
  async open(program) {
    const port = await freePort();
    if (this.closed) throw Error("Opensky is closing.");
    // Web pages can send requests to a local port, so the path is a secret.
    const path = "/" + randomBytes(16).toString("hex");
    const url = "http://127.0.0.1:" + port + path;
    const graphics = program === forGraphics;
    const child = this.spawn(join(this.dir, program), this.args(port, path), {
      cwd: this.folder(),
      windowsHide: true,
      // The server exits when this pipe closes, even if Opensky crashes.
      stdio: ["pipe", "ignore", graphics ? "pipe" : "ignore"],
    });
    this.child = child;
    // Without a chip it can use, this build quietly runs on the processor.
    let found = !graphics;
    let log = "";
    child.stderr?.on("data", (data) => {
      if (found) return;
      log = (log + data).slice(-4000);
      found = /Vulkan\d+ total size/.test(log);
    });
    const controller = new AbortController();
    const exited = new Promise((_, reject) => {
      const end = (error) => {
        if (this.child === child) this.child = this.url = null;
        reject(error);
        controller.abort();
      };
      child.once("error", end);
      child.once("exit", (code) =>
        end(
          Object.assign(Error(program + " exited with " + code + "."), {
            code,
          }),
        ),
      );
    });
    exited.catch(() => {});
    child.stdin?.on("error", () => {});
    try {
      await Promise.race([exited, this.check(url, controller.signal)]);
    } catch (error) {
      // A crash can break the connection before its exit code arrives. Wait a
      // moment for the code, since it decides which build to try next.
      let cause = error;
      if (this.child === child && error.name !== "TimeoutError")
        await Promise.race([
          exited.catch((exit) => (cause = exit)),
          delay(500, undefined, { signal: controller.signal }).catch(() => {}),
        ]);
      controller.abort();
      child.kill();
      if (this.child === child) this.child = null;
      throw cause;
    }
    if (this.child !== child) throw Error("The server stopped.");
    // The log can arrive just after the first answer.
    for (let i = 0; i < 20 && !found; i++) await delay(25);
    if (this.child !== child) throw Error("The server stopped.");
    if (!found) {
      this.child = null;
      child.kill();
      throw Error("No graphics chip for speech.");
    }
    return (this.url = url);
  }
  async check(url, stopped) {
    const signal = AbortSignal.any([
      stopped,
      AbortSignal.timeout(this.timeout),
    ]);
    const options = { redirect: "error", signal };
    for (;;) {
      const res = await this.request(url + "/health", options).catch(() => {});
      signal.throwIfAborted();
      if (res?.ok && (await res.json().catch(() => {}))?.status === "ok") break;
      await delay(50, undefined, { signal }).catch(() =>
        signal.throwIfAborted(),
      );
    }
    await this.warm(url, options);
  }
  close() {
    this.closed = true;
    this.url = null;
    this.child?.stdin?.end();
    this.child?.kill();
    this.child = null;
  }
}

class WhisperServer extends PackagedServer {
  constructor(dir, { extra, ...options } = {}) {
    super(dir, options);
    this.extra = extra;
    if (
      this.platform === "linux" &&
      !options.list &&
      existsSync(join(dir, forGraphics))
    )
      this.programs = [forGraphics, ...this.programs];
  }
  // One thread is enough to feed the graphics chip.
  free() {
    return this.programs[0] === forGraphics ? 4 : freeThreads();
  }
  // An unfinished download has another size. A processor that is too busy to
  // run it in time gets the included model.
  better(free = this.free()) {
    if (this.platform !== "linux" || !this.extra || free < 3) return;
    const file = join(this.extra, betterModel.file);
    if (statSync(file, { throwIfNoEntry: false })?.size === betterModel.size)
      return file;
  }
  available() {
    return files(this.platform, this.arch).every((name) =>
      existsSync(join(this.dir, name)),
    );
  }
  // The next request starts the included model.
  tooSlow() {
    if (!this.better(4)) return;
    this.extra = null;
    this.url = null;
    this.child?.kill();
  }
  args(port, path, free = this.free()) {
    const threads = this.programs[0] === forGraphics ? 1 : free;
    // Use a relative model path. The server can't open one that contains
    // characters outside the Windows code page, like some account names.
    return [
      ["--host", "127.0.0.1", "--port", String(port)],
      // Windows has no load average.
      this.platform === "linux" ? ["--threads", String(threads)] : [],
      ["--request-path", path, "--model", this.better(free) ?? model],
    ].flat();
  }
  async warm(url, options) {
    // Transcribe silence once. This loads the graphics code on a Mac and finds
    // an unsupported processor on Windows before anyone speaks.
    const form = new FormData();
    const silence = wave(Buffer.alloc(32000), 16000).split(",")[1];
    form.append(
      "file",
      new Blob([Buffer.from(silence, "base64")], { type: "audio/wav" }),
      "silence.wav",
    );
    form.append("response_format", "json");
    const started = performance.now();
    const res = await this.request(url + "/inference", {
      ...options,
      method: "POST",
      body: form,
    });
    if (!res.ok) throw Error("Whisper returned " + res.status + ".");
    await res.arrayBuffer();
    this.inferenceMs = performance.now() - started;
  }
}
module.exports = {
  betterModel,
  freeThreads,
  PackagedServer,
  WhisperServer,
  files,
  forGraphics,
  programs,
  forArm,
  model,
  modelDigest,
};
