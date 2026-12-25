const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { InstalledApps, parseCommand } = require("../app/installed-apps");

function menu(t, entries, options = {}) {
  const root = fs.mkdtempSync(join(tmpdir(), "opensky-menu-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (folder, id, lines) => {
    const dir = join(root, folder, "applications");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      join(dir, id + ".desktop"),
      ["[Desktop Entry]", "Exec=x", "Type=Application", ...lines].join("\n"),
    );
  };
  entries.forEach((lines, i) => put("share", "app" + i, lines));
  const apps = new InstalledApps({
    env: {
      HOME: root,
      PATH: "",
      XDG_DATA_HOME: join(root, "own"),
      XDG_DATA_DIRS: join(root, "share"),
      XDG_CURRENT_DESKTOP: "GNOME",
    },
    languages: ["en-US", "tr"],
    ...options,
  });
  return { apps, put, open: (text) => apps.find(text)?.name };
}
const name = (en, tr) => ["Name=" + en, ...(tr ? ["Name[tr]=" + tr] : [])];

test("a program opens by its Turkish or English name", (t) => {
  const { open } = menu(t, [
    name("Firefox"),
    name("Calculator", "Hesap Makinesi"),
    name("Terminal", "Uçbirim"),
    name("Text Editor", "Metin Düzenleyici"),
    name("WhatsApp"),
    name("KeePassXC"),
    name("Visual Studio Code"),
    name("Android Studio Quail 4"),
    name("LibreOffice Calc"),
    name("Microsoft Teams (PWA)"),
    name("Bookshelf", "Kitaplık"),
  ]);
  for (const [text, expected] of [
    ["Firefox'u aç", "Firefox"],
    ["firefoxu aç.", "Firefox"],
    ["Firefox’u açar mısın?", "Firefox"],
    ["open Firefox", "Firefox"],
    ["Hey Opensky, launch firefox", "Firefox"],
    ["hesap makinesini aç", "Hesap Makinesi"],
    ["hesap makinası aç", "Hesap Makinesi"],
    ["open the calculator app", "Calculator"],
    ["UÇBİRİMİ AÇ", "Uçbirim"],
    ["terminali başlat", "Terminal"],
    ["lütfen metin düzenleyiciyi aç", "Metin Düzenleyici"],
    ["vatsap'ı aç", "WhatsApp"],
    ["KeePass'ı aç", "KeePassXC"],
    ["VS Code'u aç", "Visual Studio Code"],
    ["Android Studio'yu aç", "Android Studio Quail 4"],
    ["Calc uygulamasını aç", "LibreOffice Calc"],
    ["Teams'i aç", "Microsoft Teams (PWA)"],
    ["kitaplığı aç", "Kitaplık"],
  ])
    assert.equal(open(text), expected, text);
});

test("speech recognition gets brand names, the well-known ones first", (t) => {
  const { apps } = menu(t, [
    name("Zebra Tool"),
    name("Calculator", "Hesap Makinesi"),
    name("Wine Configuration"),
    name("Android Studio Quail 4"),
    name("Firefox"),
    name("Postman (User)"),
  ]);
  assert.deepEqual(apps.brands(), ["Firefox", "Postman", "Zebra Tool"]);
  assert.deepEqual(apps.brands(1), ["Firefox"]);
  // The AI also gets the ones whose name is made of ordinary words.
  const titles = apps.titles();
  assert(titles.length > apps.brands().length);
  assert(!titles.some((name) => name.startsWith("Wine")));
  assert.equal(titles[0], "Firefox");
  for (const name of titles) assert.equal(apps.titled(name)?.name, name);
  assert.equal(apps.titled("no such program"), undefined);
  assert.equal(apps.titled(""), undefined);
});

test("other requests that end in “aç” are not a program", (t) => {
  const { open } = menu(t, [
    name("Audio Player", "Ses Oynatıcı"),
    name("Files", "Dosyalar"),
    name("Disk Cleanup", "Disk Temizliği"),
    name("Disk Usage", "Disk Kullanımı"),
    name("Firefox"),
  ]);
  for (const text of [
    "sesi aç",
    "ışığı aç",
    "kapıyı aç",
    "yeni bir dosya aç",
    "diski aç",
    "Firefox'u kapat",
    "Firefox'u aç ve haberleri oku",
    "don't open Firefox",
    "Firefox'u açma",
    "aç",
    "open",
    "",
  ])
    assert.equal(open(text), undefined, text);
});

test("a name that fits two programs opens neither, and a repeated entry is one", (t) => {
  const { open } = menu(t, [
    name("LibreOffice Calc"),
    name("LibreOffice Writer"),
    name("WinBox"),
    name("WinBox"),
  ]);
  assert.equal(open("LibreOffice'i aç"), undefined);
  assert.equal(open("WinBox'u aç"), "WinBox");
});

test("only what the app menu shows can open, and the person's own entry wins", (t) => {
  const { open, put, apps } = menu(t, [
    [...name("Hidden One"), "NoDisplay=true"],
    [...name("Hidden Two"), "Hidden=true"],
    [...name("Text Mode"), "Terminal=true"],
    [...name("Other Desktop"), "OnlyShowIn=KDE;"],
    [...name("Not Here"), "NotShowIn=GNOME;"],
    [...name("Missing"), "TryExec=/no/such/program"],
    ["Name=Real", "[Desktop Action x]", "Name=Action"],
    name("Shared"),
  ]);
  for (const text of [
    "Hidden One",
    "Hidden Two",
    "Text Mode",
    "Other Desktop",
    "Not Here",
    "Missing",
    "Action",
  ])
    assert.equal(open("open " + text), undefined, text);
  assert.equal(open("open Real"), "Real");
  assert.equal(open("open Shared"), "Shared");
  // A new folder of entries is noticed without a restart.
  put("own", "app7", [...name("Shared"), "NoDisplay=true"]);
  assert.equal(open("open Shared"), undefined);
  assert.ok(apps.list().every((app) => app.name !== "Shared"));
});

test("the menu entry's own command starts, with no shell and no words from the request", async (t) => {
  const calls = [];
  let event = ["exit", 0];
  const { apps } = menu(
    t,
    [["Exec=env A=b firefox --new %U", ...name("Firefox")]],
    {
      run: (...args) => {
        calls.push(args);
        const child = new EventEmitter();
        child.unref = () => {};
        setImmediate(() => child.emit(...event));
        return child;
      },
    },
  );
  assert.equal(apps.find("Firefox'u aç; rm -rf ~"), undefined);
  const app = apps.find("Firefox'u aç");
  await apps.open(app);
  const [[program, args, options]] = calls;
  assert.equal(program, "env");
  assert.deepEqual(args, ["A=b", "firefox", "--new"]);
  assert.equal(options.shell, undefined);
  // It's still running after a moment.
  event = ["spawn"];
  await apps.open(app);
  for (event of [
    ["exit", 1],
    ["error", Error("ENOENT")],
  ])
    await assert.rejects(apps.open(app), /Could not open Firefox/);
});

test("commands are read as the desktop entry standard quotes them", () => {
  for (const [text, words] of [
    ["ptyxis", ["ptyxis"]],
    ["code %F", ["code"]],
    ['"/opt/My App/run" --name="a b" %u', ["/opt/My App/run", "--name=a b"]],
    [String.raw`sh -c "echo \"hi\" \$HOME"`, ["sh", "-c", 'echo "hi" $HOME']],
    ["x 100%% %i a%cb", ["x", "100%", "ab"]],
    ["", []],
    [undefined, []],
  ])
    assert.deepEqual(parseCommand(text), words);
});

test("a program with a service is asked to show itself, and started if that fails", async (t) => {
  const calls = [];
  const codes = [];
  const { apps, put } = menu(t, [], {
    run: (program, args, { env }) => {
      calls.push([program, ...args, env.XDG_ACTIVATION_TOKEN]);
      const child = new EventEmitter();
      child.unref = () => {};
      setImmediate(() => child.emit("exit", codes.shift()));
      return child;
    },
  });
  const clock = ["DBusActivatable=true", "Exec=gnome-clocks %U"];
  put("share", "org.gnome.clocks", [...clock, ...name("Clocks")]);
  put("share", "plain", [
    "DBusActivatable=true",
    "Exec=/usr/bin/plain",
    ...name("Plain"),
  ]);
  const extra = { XDG_ACTIVATION_TOKEN: "token" };
  const app = apps.forCommand(["gnome-clocks"]);
  assert.equal(app.name, "Clocks");
  assert.equal(apps.forCommand(["plain"]), undefined);
  assert.equal(apps.forCommand(undefined), undefined);
  codes.push(0);
  await apps.open(app, extra);
  codes.push(1, 0);
  await apps.open(app, extra);
  const service = ["gapplication", "launch", "org.gnome.clocks", "token"];
  assert.deepEqual(calls, [service, service, ["gnome-clocks", "token"]]);
});
