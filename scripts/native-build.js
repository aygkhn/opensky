// Builds a small server from pinned source for the installer. Git verifies
// the commit, and nothing is tuned for the machine that builds it.
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { availableParallelism, tmpdir } = require("node:os");
const { join } = require("node:path");

const { forGraphics } = require("../app/whisper");

const project = join(__dirname, "..");
const recipe = join(project, "packaging", "servers");
const { platform } = process;
const { arch } = process;
const digest = (data) => createHash("sha256").update(data).digest("hex");
function run(program, args, cwd) {
  const { status, signal, error } = spawnSync(program, args, {
    cwd,
    stdio: "inherit",
  });
  if (error?.code === "ENOENT")
    throw Error(
      `${program} is required to build Opensky's servers. Install Git, CMake and a C++ toolchain.`,
    );
  if (error) throw error;
  if (signal) throw Error(`${program} stopped by ${signal}.`);
  if (status !== 0) throw Error(`${program} exited with ${status}.`);
}
const shared = [
  "-DCMAKE_BUILD_TYPE=Release",
  "-DBUILD_SHARED_LIBS=OFF",
  // Never tune for the build machine. The app runs on other people's.
  "-DGGML_NATIVE=OFF",
  "-DGGML_OPENMP=OFF",
  "-DGGML_CCACHE=OFF",
];
// What the graphics build needs. Without it, speech uses the processor.
function hasVulkan() {
  const found = (...command) =>
    spawnSync(command[0], command.slice(1), { stdio: "ignore" }).status === 0;
  return (
    found("glslc", "--version") &&
    found("pkg-config", "--exists", "vulkan", "SPIRV-Headers")
  );
}
function serverBuilds(target, vulkan = hasVulkan) {
  if (target === "whisper-server" && vulkan())
    return { [target]: [], [forGraphics]: ["-DGGML_VULKAN=ON"] };
  return { [target]: [] };
}

// builds: what to call each program and the flags it needs.
function compile({ name, source, target, flags, builds, output }) {
  const options = [
    ...shared,
    "-DOPENSKY_TARGET=" + target,
    "-DCMAKE_PROJECT_INCLUDE=" + join(recipe, "parent.cmake"),
    ...flags,
  ];
  const stamp = join(output, ".build");
  const id = digest(
    JSON.stringify([source, options.slice(0, -1 - flags.length), flags]) +
      JSON.stringify(builds) +
      fs.readFileSync(join(recipe, "parent.cpp")) +
      fs.readFileSync(join(recipe, "parent.cmake")),
  );
  if (
    [...Object.keys(builds), "LICENSE"].every((file) =>
      fs.existsSync(join(output, file)),
    ) &&
    fs.existsSync(stamp) &&
    fs.readFileSync(stamp, "utf8") === id
  )
    return console.log(name + " is up to date in " + output);
  const work = fs.mkdtempSync(join(tmpdir(), "opensky-build-"));
  try {
    const checkout = join(work, "source");
    fs.mkdirSync(checkout);
    run("git", ["init", "-q"], checkout);
    run(
      "git",
      ["fetch", "-q", "--depth", "1", source.url, source.commit],
      checkout,
    );
    run("git", ["checkout", "-q", "FETCH_HEAD"], checkout);
    for (const [file, extra] of Object.entries(builds)) {
      const dir = join(work, file);
      run("cmake", ["-S", checkout, "-B", dir, ...options, ...extra]);
      run("cmake", [
        ...["--build", dir, "--config", "Release"],
        // Without a number, Make starts every compiler at once and can fill the
        // memory of a small computer.
        ...["--target", target, "--parallel", String(availableParallelism())],
      ]);
      const built = [
        join(dir, "bin", "Release", target),
        join(dir, "bin", target),
      ].find(fs.existsSync);
      if (!built) throw Error("CMake did not produce " + target + ".");
      run("strip", ["-x", built]);
      fs.copyFileSync(built, join(output, file));
    }
    fs.copyFileSync(join(checkout, "LICENSE"), join(output, "LICENSE"));
    fs.writeFileSync(stamp, id);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(name + " built in " + output);
}
function folder(name) {
  const output = join(project, "vendor", name, platform + "-" + arch);
  fs.mkdirSync(output, { recursive: true });
  return output;
}
module.exports = { compile, folder, digest, platform, serverBuilds };
