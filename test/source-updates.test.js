const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { SourceUpdates, readSource } = require("../app/source-updates");

const source = {
  commit: "a".repeat(40),
  repository: "someone/opensky",
  folder: "/home/someone/opensky",
};
function fixture(answers, { reply, exit = 0, ...options } = {}) {
  const events = [];
  const client = new SourceUpdates({
    source,
    pid: 42,
    app: {
      getVersion: () => "0.9.14",
      isPackaged: true,
      quit: () => events.push("quit"),
    },
    shell: { openExternal: async (url) => events.push(url) },
    request: async (url) => {
      assert.equal(
        url,
        `https://api.github.com/repos/someone/opensky/compare/${source.commit}...main`,
      );
      return reply?.() ?? Response.json({ status: "ahead", ahead_by: 12 });
    },
    run: (folder, args) => {
      assert.equal(folder, source.folder);
      events.push(args.join(" "));
      const child = new EventEmitter();
      child.unref = () => {};
      if (args[0] === "--prepare") setImmediate(() => child.emit("exit", exit));
      return child;
    },
    ask: async ({ title, action }) => {
      events.push(action || title);
      return answers.shift();
    },
    busy: () => false,
    beforeRestart: () => events.push("stop"),
    ...options,
  });
  return { client, events };
}

test("a copy built from source builds the fork's new version and swaps it after quitting", async () => {
  const { client, events } = fixture([true, true]);
  await client.check();
  assert.deepEqual(events, [
    "Download update",
    "--prepare",
    "Restart",
    "stop",
    "--swap 42",
    "quit",
  ]);
});

test("the daily check only makes an offer, and never builds by itself", async () => {
  const { client, events } = fixture([false]);
  client.enabled = true;
  await client.check(false);
  assert.deepEqual(events, []);
  assert.equal(client.offer.version, "0.9.14+12");
  assert.equal(client.ready, undefined);
  // The button on the offer asks before it builds.
  await client.page();
  assert.deepEqual(events, ["Download update"]);
});

test("a failed build is reported and never installed", async () => {
  const { client, events } = fixture([true, true], { exit: 1 });
  await client.check();
  assert.deepEqual(events, [
    "Download update",
    "--prepare",
    "View releases",
    "https://github.com/someone/opensky",
  ]);
  assert.equal(client.ready, undefined);
});

test("nothing is offered for the same, a newer or an unknown commit", async () => {
  for (const reply of [
    () => Response.json({ status: "identical", ahead_by: 0 }),
    () => Response.json({ status: "behind", ahead_by: 0 }),
    () => Response.json({ status: "diverged", ahead_by: 3 }),
    () => new Response("{}", { status: 404 }),
  ]) {
    const { client, events } = fixture([], { reply });
    await client.check();
    assert.deepEqual(events, ["Opensky is up to date"]);
  }
});

test("only a complete record from the installer turns this on", (t) => {
  const folder = fs.mkdtempSync(join(tmpdir(), "opensky-source-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  assert.equal(readSource(folder), null);
  const write = (data) =>
    fs.writeFileSync(join(folder, "source.json"), JSON.stringify(data));
  write(source);
  assert.deepEqual(readSource(folder), source);
  for (const bad of [
    { commit: "main" },
    { repository: "../x" },
    { repository: "a/b/c" },
    { repository: undefined },
    { folder: "relative" },
  ]) {
    write({ ...source, ...bad });
    assert.equal(readSource(folder), null);
  }
});
