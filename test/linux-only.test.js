const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const { isRemoved, packageFile, unlink } = require("../scripts/linux-only");

const root = join(__dirname, "..");

test("no file for Mac or Windows is left, and Linux files are kept", () => {
  const files = execFileSync("git", ["ls-files"], { cwd: root })
    .toString()
    .trim()
    .split("\n")
    .filter((file) => fs.existsSync(join(root, file)));
  assert.deepEqual(files.filter(isRemoved), []);
  for (const file of [
    "app/controls/linux.js",
    "app/controls/window.js",
    "app/window-only.js",
    "scripts/run-window.js",
    "test/window-lifecycle.test.js",
  ])
    assert.equal(isRemoved(file), false);
  const text = fs.readFileSync(join(root, "package.json"), "utf8");
  assert.equal(packageFile(text), text);
});

test("a link to a removed file keeps its words", () => {
  assert.equal(
    unlink(
      "[a](app/windows-apps.js), [b](app/bar.js), [c](https://x.y/test/mac-a.test.js)",
      "PRODUCT.md",
    ),
    "a, [b](app/bar.js), [c](https://x.y/test/mac-a.test.js)",
  );
  assert.equal(unlink("[a](../app/windows-apps.js#L3)", "docs/x.md"), "a");
});

test("new work is merged without its Mac and Windows files", (t) => {
  const repo = fs.mkdtempSync(join(tmpdir(), "opensky-merge-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const env = {
    PATH: process.env.PATH,
    HOME: repo,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.org",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.org",
  };
  const git = (...args) =>
    execFileSync("git", args, { cwd: repo, env, stdio: "pipe" })
      .toString()
      .trim();
  const put = (file, text) => {
    fs.mkdirSync(dirname(join(repo, file)), { recursive: true });
    fs.writeFileSync(join(repo, file), text);
  };
  const commit = (message) => {
    git("add", "-A");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  const merge = (commit) =>
    execFileSync("bash", ["scripts/merge-upstream.sh", commit], {
      cwd: repo,
      env,
      stdio: "pipe",
    })
      .toString()
      .trim();
  const pkg = (version) =>
    JSON.stringify({
      version,
      scripts: { pack: "x" },
      build: { mac: {}, linux: {} },
    });
  git("init", "-qb", "upstream");
  put("app/bar.js", "one\n");
  put("app/native.js", "drivers\n");
  put("app/windows-apps.js", "one\n");
  put(".github/workflows/ci.yml", "theirs\n");
  put("README.md", "[apps](app/windows-apps.js)\n\nmiddle\n\nend\n");
  put("package.json", pkg("1.0.0"));
  const first = commit("first");
  // This fork: the same, without the other systems.
  git("checkout", "-qb", "main");
  fs.rmSync(join(repo, "app/windows-apps.js"));
  put("app/native.js", "none\n");
  put("README.md", "apps\n\nmiddle\n\nend\n");
  put("package.json", packageFile(pkg("1.0.0")));
  put(".github/workflows/ci.yml", "ours\n");
  commit("Linux-only copy of saadkamal/opensky 0");
  for (const file of ["linux-only.js", "merge-upstream.sh"])
    put("scripts/" + file, fs.readFileSync(join(root, "scripts", file)));
  commit("ours only");

  git("checkout", "-q", "upstream");
  put("app/windows-apps.js", "two\n");
  put("app/native.js", "more drivers\n");
  put("test/windows-new.test.js", "new\n");
  put("app/bar.js", "two\n");
  put(".github/workflows/ci.yml", "theirs again\n");
  put("README.md", "[apps](app/windows-apps.js)\n\nmiddle\n\nnew end\n");
  put("package.json", pkg("1.1.0"));
  const second = commit("second");
  git("checkout", "-q", "main");
  assert.equal(merge(first), "current");
  assert.equal(merge(second), "merged");
  const read = (file) => fs.readFileSync(join(repo, file), "utf8");
  assert.equal(read("app/bar.js"), "two\n");
  assert.equal(read("app/native.js"), "none\n");
  assert.equal(read(".github/workflows/ci.yml"), "ours\n");
  assert.equal(read("README.md"), "apps\n\nmiddle\n\nnew end\n");
  assert.deepEqual(JSON.parse(read("package.json")).build, { linux: {} });
  assert.equal(JSON.parse(read("package.json")).version, "1.1.0");
  assert.equal(fs.existsSync(join(repo, "app/windows-apps.js")), false);
  assert.equal(fs.existsSync(join(repo, "test/windows-new.test.js")), false);
  assert.equal(merge(second), "current");
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("worktree", "list").split("\n").length, 1);

  // A real conflict changes nothing.
  put("app/bar.js", "ours\n");
  const before = commit("ours");
  git("checkout", "-q", "upstream");
  put("app/bar.js", "three\n");
  const third = commit("third");
  git("checkout", "-q", "main");
  assert.equal(merge(third), "conflict");
  assert.equal(git("rev-parse", "HEAD"), before);
  assert.equal(git("status", "--porcelain"), "");
});
