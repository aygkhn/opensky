const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  expectApps,
  modelTool,
  tool,
  validate,
  validateModel,
} = require("../app/commands");
const { upToNextLook } = require("../app/controls/guard");
const { cost } = require("../app/controls/cost");
const { linux } = require("../app/linux");
const { siteAddress } = require("../app/address");

const only = { skip: process.platform !== "linux" };
const stroke = (path = [[500, 500]]) => ({
  action: "click_drag",
  x: 100,
  y: 100,
  path,
  effect: "none",
});
const click = { action: "click", x: 5, y: 5, effect: "none" };

test("a drag needs a start and a path inside the screen", only, () => {
  validateModel([stroke()]);
  validateModel([stroke(Array.from({ length: 80 }, () => [1, 1000]))]);
  for (const path of [
    undefined,
    [],
    [[1]],
    [[1, 2, 3]],
    [[1, 1001]],
    [[-1, 5]],
    [["1", 2]],
    Array.from({ length: 81 }, () => [1, 1]),
  ])
    assert.throws(() => validate([{ ...stroke(), path }]), /Invalid path/);
  assert.throws(
    () => validate([{ action: "click_drag", path: [[1, 1]] }]),
    /Invalid path/,
  );
});

test("strokes can follow each other, other clicks still need a look", () => {
  const count = (steps) => upToNextLook(steps).steps.length;
  assert.equal(count([stroke(), stroke(), stroke()]), 3);
  assert.equal(count([stroke(), stroke(), click]), 2);
  assert.equal(count([click, stroke()]), 1);
  assert.equal(
    count([stroke(), { action: "press", text: "a" }, stroke()]),
    2,
    "a key can change what is under the next stroke",
  );
});

test("dragging a file or an unnamed place asks like a move or a click", () => {
  const item = { role: "listitem", name: "Report.pdf" };
  assert.equal(cost(stroke(), { item }), "move");
  assert.equal(cost(stroke(), {}), null);
  assert.equal(cost({ ...stroke(), effect: undefined }, {}), "unknown");
  const button = { role: "button", name: "Delete" };
  assert.equal(cost(stroke(), { item: button }), "delete");
});

test("X11 holds the button along the path and always lets go", async () => {
  const calls = [];
  let fails = false;
  const driver = linux({}, async (name, args) => {
    calls.push([name, ...args]);
    if (fails && args[0] === "mousedown") throw Error("gone");
  });
  await driver.drag({}, [
    [3, 4],
    [5, 6],
  ]);
  const [args] = calls.splice(0);
  assert.deepEqual(args.slice(0, 3), ["xdotool", "mousedown", "1"]);
  assert.deepEqual(args.slice(-2), ["mouseup", "1"]);
  assert.deepEqual(
    args.flatMap((arg, i) =>
      arg === "--sync" ? [args.slice(i + 1, i + 3)] : [],
    ),
    [
      ["3", "4"],
      ["5", "6"],
    ],
  );
  fails = true;
  await assert.rejects(driver.drag({}, [[3, 4]]), /gone/);
  assert.deepEqual(calls.at(-1), ["xdotool", "mouseup", "1"]);
});

test("the AI can open the programs in the app menu and no others", (t) => {
  const none = { names: () => [], find: () => undefined };
  t.after(() => expectApps(none));
  const open = (text) => validate([{ action: "open", text }])[0].text;
  assert.throws(() => open("KiCad"), /Unsupported app/);
  expectApps({
    names: () => ["KiCad"],
    find: (name) => (/^kicad$/i.test(name) ? "KiCad" : undefined),
  });
  assert.equal(open("kicad"), "KiCad");
  assert.throws(() => open("rm -rf"), /Unsupported app/);
  const described = (from) =>
    from.parameters.properties.steps.items.properties.text.description;
  assert.match(described(modelTool({})), /Also installed: KiCad$/);
  assert.doesNotMatch(
    described(tool),
    /KiCad/,
    "the shared tool stays as it is",
  );
});

test(
  "the AI opens a site by its address, and carries nothing else along",
  only,
  () => {
    const open = (text) => validate([{ action: "open", text }])[0].text;
    assert.equal(open("jspaint.app"), "https://jspaint.app/");
    assert.equal(open("https://github.com/a/b"), "https://github.com/a/b");
    const search = "https://www.google.com/search?q=fenerbah%C3%A7e+logo";
    assert.equal(open(search), search);
    for (const text of [
      "http://example.org",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://name:word@example.org",
      "https://example.org/?words=private",
      "https://example.org/#private",
      "https://example.org:8443/",
      "https://www.google.com/search?q=a&next=b",
      "localhost",
      "192.168.1.1",
      "rm -rf x.org",
    ]) {
      assert.equal(siteAddress(text), undefined, text);
      assert.throws(() => open(text), /Unsupported app/, text);
    }
  },
);

test("an address typed on a desktop that hides the app in front needs no question", () => {
  const type = (text, effect = "none") =>
    cost({ action: "type", text, effect }, { app: null });
  assert.equal(type("jspaint.app\n"), null);
  assert.equal(type("jspaint.app\n", "send"), "send");
  for (const text of ["ls\n", "see you\n", "a.org\nls\n", "a.org?q=b\n"])
    assert.equal(type(text), "unknown", text);
  const app = { id: "gnome-terminal", name: "Terminal" };
  assert.equal(
    cost({ action: "type", text: "a.org\n", effect: "none" }, { app }),
    "run",
  );
});
