// Opens any program in the Linux app menu by its name, in the person's language
// or in English. Only the person's own words get here, never a model's step,
// and the names stay on this computer.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { homedir } = require("node:os");
const path = require("node:path");
const { withoutCommandPrefix } = require("./commands");

// Compare names the way they sound, so "Winbox", "win box" and a missing accent
// are the same.
const plain = (text) =>
  text
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ı", "i")
    .replaceAll("’", "'")
    .replace(/[^\p{L}\p{N}'+]+/gu, " ")
    .trim();
const squeeze = (text) =>
  text
    .replace(/[' ]/g, "")
    .replaceAll("w", "v")
    .replaceAll("x", "ks")
    .replaceAll("ck", "k")
    .replace(/(.)\1+/gu, "$1");

function parseEntry(text, languages) {
  const entry = {};
  let inside = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("[")) {
      if (inside) break;
      inside = line.trim() === "[Desktop Entry]";
    } else if (inside) {
      const [, key, value] = /^([\w-]+(?:\[[^\]]+\])?)\s*=\s*(.*)$/.exec(
        line,
      ) ?? [undefined, "", ""];
      if (key) entry[key] = value.trim();
    }
  }
  const names = [
    ...languages.map((language) => entry[`Name[${language}]`]),
    entry.Name,
  ].filter(Boolean);
  return { ...entry, names: [...new Set(names)] };
}

// The program and its arguments, as the desktop entry standard quotes them. No
// shell reads them. A code such as %U stands for files, and there are none.
function parseCommand(text = "") {
  const words = text
    // Strings in an entry have escapes of their own, before the quoting.
    .replace(/\\([snrt\\])/g, (_, c) =>
      c === "\\" ? "\\" : { s: " ", n: "\n", r: "\r", t: "\t" }[c],
    )
    .match(/(?:"(?:\\.|[^"\\])*"|[^\s"])+/g);
  return (words ?? [])
    .map((word) =>
      word.replace(/"((?:\\.|[^"\\])*)"/g, (_, inner) =>
        inner.replace(/\\(.)/g, "$1"),
      ),
    )
    .filter((word) => !/^%[a-zA-Z]$/.test(word))
    .map((word) => word.replace(/%(.)/g, (_, c) => (c === "%" ? "%" : "")));
}

function onPath(program, env) {
  const usable = (file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };
  return path.isAbsolute(program)
    ? usable(program)
    : (env.PATH || "")
        .split(":")
        .some((dir) => dir && usable(path.join(dir, program)));
}

function shown(entry, env) {
  const desktops = (env.XDG_CURRENT_DESKTOP || "").split(":").filter(Boolean);
  const has = (list) =>
    list.split(";").some((name) => name && desktops.includes(name));
  return (
    entry.Type === "Application" &&
    entry.names.length > 0 &&
    entry.NoDisplay !== "true" &&
    entry.Hidden !== "true" &&
    // Which terminal to use isn't ours to guess.
    entry.Terminal !== "true" &&
    (!entry.OnlyShowIn || has(entry.OnlyShowIn)) &&
    (!entry.NotShowIn || !has(entry.NotShowIn)) &&
    (!entry.TryExec || onPath(entry.TryExec, env))
  );
}

function folders(env) {
  const home =
    env.XDG_DATA_HOME || path.join(env.HOME || homedir(), ".local/share");
  const shared = env.XDG_DATA_DIRS || "/usr/local/share:/usr/share";
  return [...new Set([home, ...shared.split(":")])]
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, "applications"));
}

// "open Firefox", "Firefox'u aç", "metin düzenleyiciyi başlat".
function wanted(input) {
  const text = withoutCommandPrefix(input.trim())
    .replace(/[.!?。]+$/u, "")
    .trim();
  const english =
    /^(?:open|launch|start)(?: up)? (?:the |my )?(.{2,60}?)(?: (?:app|program))?$/iu.exec(
      text,
    );
  if (english) return { name: plain(english[1]) };
  const turkish =
    /^(?:lütfen )?(.{2,60}?)(?: (?:uygulamasını|programını))? (?:aç|açar mısın|açsana|başlat|çalıştır)$/iu.exec(
      text,
    );
  if (turkish) return { name: plain(turkish[1]), turkish: true };
}
// What Turkish adds to a name before "aç", without accents: Firefox'u,
// Ayarlar'ı, makinesini, düzenleyiciyi, Discord'a.
const ending = /'?(?:[yn]?[iu]|[yn]?[ae])$/u;
// Programs people often ask for come first when only some names fit.
const popular =
  /^(?:Firefox|WhatsApp|Telegram|Excel|Word|PowerPoint|Outlook|Microsoft Teams|Microsoft Edge|Visual Studio Code|Zoom|Postman|Obsidian|Steam|GIMP|Inkscape|Blender|KiCad|Discord|Slack|Spotify|Thunderbird|VLC|OBS Studio|Signal|Audacity|Krita)$/;
const title = (name) => name.replace(/[\p{C}\s]+/gu, " ").trim();
// Short names people say, where the menu has the full one.
const short = { "vs code": "visual studio code", vscode: "visual studio code" };
const hard = { b: "p", c: "c", d: "t", g: "k" };
function spellings({ name, turkish }) {
  const found = [name];
  if (turkish && ending.test(name)) {
    const bare = name.replace(ending, "");
    found.push(bare, name.replace(/'?[iuae]$/u, ""));
    // kitaplık becomes kitaplığı.
    const last = bare.at(-1);
    if (hard[last]) found.push(bare.slice(0, -1) + hard[last]);
  }
  for (const text of [...found])
    if (Object.hasOwn(short, text)) found.push(short[text]);
  return [...new Set(found)].filter((text) => text.length > 1);
}

// Whether two names differ by one letter at most.
function close(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j))
    j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

class InstalledApps {
  constructor({ env = process.env, languages = [], run = spawn } = {}) {
    Object.assign(this, { env, run });
    this.speak(languages);
  }
  // The languages someone may say a name in, the most likely first.
  speak(languages) {
    this.languages = [
      ...new Set(
        languages.flatMap((tag) => {
          const [base, ...rest] = tag.split(/[-_]/);
          return rest.length ? [[base, ...rest].join("_"), base] : [base];
        }),
      ),
    ];
    this.stamp = null;
  }
  // Installing or removing a program changes its folder.
  list() {
    const dirs = folders(this.env);
    const stamp = dirs
      .map((dir) => {
        try {
          return fs.statSync(dir).mtimeMs;
        } catch {
          return 0;
        }
      })
      .join();
    if (stamp === this.stamp) return this.apps;
    const seen = new Set();
    this.apps = [];
    for (const dir of dirs) {
      let files = [];
      try {
        files = fs.readdirSync(dir).filter((file) => file.endsWith(".desktop"));
      } catch {}
      for (const id of files.sort()) {
        // An entry in an earlier folder replaces a later one, even to hide it.
        if (seen.has(id)) continue;
        seen.add(id);
        try {
          const entry = parseEntry(
            fs.readFileSync(path.join(dir, id), "utf8"),
            this.languages,
          );
          if (!shown(entry, this.env)) continue;
          const command = parseCommand(entry.Exec);
          if (!command.length) continue;
          const words = entry.names.map((name) =>
            plain(name.replace(/ \([^)]*\)$/u, "")),
          );
          this.apps.push({
            command,
            folder: entry.Path,
            service:
              entry.DBusActivatable === "true" &&
              /^[\w-]+(?:\.[\w-]+)+\.desktop$/.test(id) &&
              id.slice(0, -".desktop".length),
            name: entry.names[0],
            names: entry.names,
            words,
            sounds: words.map(squeeze),
          });
        } catch {}
      }
    }
    this.stamp = stamp;
    return this.apps;
  }
  // Brand names for speech recognition, which otherwise hears "Post maniaç" for
  // "Postman'i aç". A name with a translation is made of ordinary words.
  brands(limit = 16) {
    const names = this.list()
      .filter((app) => app.names.length === 1)
      .map((app) => app.name.replace(/ \([^)]*\)$/u, ""))
      .filter((name) => /^(?!Wine)\p{L}{3,}(?: \p{L}+){0,2}$/u.test(name))
      .filter((name) => name.length <= 20);
    return [...new Set(names)]
      .sort((a, b) => popular.test(b) - popular.test(a))
      .slice(0, limit);
  }
  // Names in the app menu, for the AI to choose from.
  titles(limit = 120) {
    const names = this.list().map((app) => title(app.name));
    return [...new Set(names)]
      .filter((name) => name.length > 1 && name.length <= 40)
      .filter((name) => !/^Wine/.test(name))
      .sort((a, b) => popular.test(b) - popular.test(a))
      .slice(0, limit);
  }
  // The one it chose. Exactly that name comes first: "KiCad" isn't one of its
  // tools.
  titled(name) {
    const text = plain(name);
    const app = this.list().find((app) => plain(title(app.name)) === text);
    return app ?? (text.length > 1 ? this.named({ name: text }) : undefined);
  }
  // The one program these words name. Two different programs are no answer.
  find(input) {
    const request = wanted(input);
    return request && this.named(request);
  }
  named({ name, turkish }) {
    const options = spellings({ name, turkish });
    const sounds = options.map(squeeze).filter((sound) => sound.length > 1);
    const pick = (matches) => {
      const found = this.list().filter(matches);
      // Two entries with the same name are the same choice for a person.
      return new Set(found.map((app) => app.name)).size === 1
        ? { app: found[0] }
        : found.length
          ? {}
          : null;
    };
    const result =
      pick((app) => app.sounds.some((sound) => sounds.includes(sound))) ??
      // "Android Studio" for "Android Studio Quail", "Calc" for "LibreOffice
      // Calc". One word has to be in every translation, as a brand is. Else
      // "sesi aç", turn the sound on, would open "Ses Oynatıcı".
      pick((app) =>
        options.some((option) => {
          const part = (words) =>
            words.startsWith(option + " ") || words.endsWith(" " + option);
          return option.includes(" ")
            ? app.words.some(part)
            : option.length > 2 && app.words.every(part);
        }),
      ) ??
      // Speech recognition often gets one letter of a name wrong.
      pick((app) =>
        app.sounds.some(
          (sound) =>
            sound.length > 4 &&
            sounds.some(
              (heard) =>
                heard.length > 4 &&
                (close(heard, sound) ||
                  // KeePass for KeePassXC.
                  (sound.startsWith(heard) && sound.length - heard.length < 4)),
            ),
        ),
      );
    const app = result?.app;
    if (!app) return;
    // Call it what the person called it.
    const said = app.sounds.findIndex((sound) => sounds.includes(sound));
    return { ...app, name: app.names[Math.max(said, 0)] };
  }
  // The menu entry behind a command such as gnome-calculator.
  forCommand([program] = []) {
    return this.list().find(
      (app) => app.service && path.basename(app.command[0]) === program,
    );
  }
  async open(app, extra) {
    // A program with a service comes to the front even if it's open already.
    // `gio launch` would hang up before one that has yet to start has read the
    // request, and no window would open.
    if (app.service)
      try {
        return await this.start(["gapplication", "launch", app.service], {
          extra,
          patience: 10_000,
        });
      } catch {}
    try {
      await this.start(app.command, { extra, folder: app.folder });
    } catch (cause) {
      throw Error("Could not open " + app.name + ".", { cause });
    }
  }
  // Settled when it ends, or by still running after some patience.
  start([program, ...args], { extra, folder, patience = 250 }) {
    return new Promise((resolve, reject) => {
      const child = this.run(program, args, {
        stdio: "ignore",
        detached: true,
        ...(folder && { cwd: folder }),
        ...(extra && { env: { ...this.env, ...extra } }),
      });
      child.once("error", reject);
      // A program that hands over to a running copy ends right away with 0.
      child.once("exit", (code) =>
        code ? reject(Error(program + " ended with " + code)) : resolve(),
      );
      child.once("spawn", () => {
        child.unref();
        setTimeout(resolve, patience).unref();
      });
    });
  }
}

module.exports = { InstalledApps, parseCommand };
