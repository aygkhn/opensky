const { test } = require("node:test");
const assert = require("node:assert/strict");
const { System } = require("../app/system");

function desktop(answers = {}, options = {}) {
  const calls = [];
  const system = new System({
    exec: (program, args, _, done) => {
      const line = [program, ...args].join(" ");
      calls.push(line);
      const found = Object.entries(answers).find(([key]) => line.includes(key));
      if (found?.[1] instanceof Error) done(found[1]);
      else done(null, found?.[1] ?? "");
    },
    ...options,
  });
  const run = (control, value) => system.run({ control, value });
  return { calls, run };
}

test("the sound changes in steps, never above 100%, and comes back when turned up", async () => {
  const { calls, run } = desktop({ "get-volume": "Volume: 0.50\n" });
  assert.deepEqual(await run("volume", 10), [
    "Sound {percent}%",
    { percent: 50 },
  ]);
  assert.deepEqual(calls, [
    "wpctl set-mute @DEFAULT_AUDIO_SINK@ 0",
    "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 10%+",
    "wpctl get-volume @DEFAULT_AUDIO_SINK@",
  ]);
  calls.length = 0;
  await run("volume", -10);
  await run("volume-to", 0);
  assert.equal(calls[0], "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 10%-");
  assert.equal(calls[2], "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 0%");
  assert(!calls.some((call) => call.includes("set-mute")));
});

test("a media key goes to the player that is playing", async () => {
  const { calls, run } = desktop({
    ListNames:
      "(['org.mpris.MediaPlayer2.idle', 'org.mpris.MediaPlayer2.firefox.i1'],)",
    "firefox.i1 --object-path /org/mpris/MediaPlayer2 --method org.freedesktop.DBus.Properties.Get":
      "(<'Playing'>,)",
    "idle --object-path /org/mpris/MediaPlayer2 --method org.freedesktop.DBus.Properties.Get":
      "(<'Paused'>,)",
  });
  assert.deepEqual(await run("media", "Next"), ["Done"]);
  assert.match(calls.at(-1), /MediaPlayer2\.firefox\.i1 .*Player\.Next$/);
  assert.deepEqual(await desktop({ ListNames: "([],)" }).run("media", "Next"), [
    "Nothing is playing.",
  ]);
});

test("the brightness never goes so low that nothing can be seen", async () => {
  const files = {
    readdirSync: () => ["intel_backlight"],
    readFileSync: (file) =>
      file.endsWith("max_brightness") ? "1000\n" : "80\n",
  };
  const { calls, run } = desktop({}, { files });
  assert.deepEqual(await run("brightness", -10), [
    "Brightness {percent}%",
    { percent: 5 },
  ]);
  assert.match(calls[0], /SetBrightness ssu backlight intel_backlight 50$/);
  const none = { readdirSync: () => [], readFileSync: assert.fail };
  const [text] = await desktop({}, { files: none }).run("brightness", 10);
  assert.match(text, /can’t be changed/);
});

test("the time comes from this computer", async () => {
  const now = () => new Date(2026, 11, 25, 18, 5);
  const { calls, run } = desktop({}, { now, locale: () => "tr" });
  assert.deepEqual(await run("time"), ["18:05"]);
  assert.match((await run("date"))[0], /25 Aralık 2026 Cuma/);
  assert.deepEqual(calls, []);
});

test("a microphone left almost silent is raised, and any other is left alone", async () => {
  const hear = async (said) => {
    const calls = [];
    const system = new System({
      exec: (program, args, _, done) => {
        calls.push([program, ...args].join(" "));
        done(null, said);
      },
    });
    return [await system.hear(), calls.slice(1)];
  };
  assert.deepEqual(await hear("Volume: 0.08\n"), [
    true,
    ["wpctl set-volume @DEFAULT_AUDIO_SOURCE@ 0.7"],
  ]);
  for (const said of [
    "Volume: 0.30\n",
    "Volume: 1.00\n",
    "Volume: 0.08 [MUTED]\n",
    "",
  ])
    assert.deepEqual(await hear(said), [false, []]);
});

test("the disk is measured where a person's own files are", async () => {
  const system = new System({
    files: {
      statfsSync: () => ({ bsize: 4096, blocks: 125e6, bavail: 25e6 }),
    },
  });
  assert.deepEqual(await system.run({ control: "disk" }), [
    "{free} GB free of {total} GB",
    { free: 102, total: 512 },
  ]);
});
