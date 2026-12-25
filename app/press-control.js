// "Ara'ya tıkla" without the AI. Programs on Linux name their buttons for
// screen readers, so a button that a person names can be pressed directly.
const { spawn } = require("node:child_process");
const path = require("node:path");
const { cost } = require("./controls/cost");
const { plain } = require("./turkish");

const kinds =
  "(?: (?:düğmesi|butonu|tuşu|linki|bağlantısı|sekmesi|menüsü|kutusu|alanı|seçeneği)(?:n[ae])?)";
// Which control a request names, with and without the ending of the name.
function namedControl(input, language = "auto") {
  if (["auto", "tr"].includes(language)) {
    const said = new RegExp(
      `^(.+?)(${kinds})?('?[yn]?[ae])? (?:tıkla|bas)$`,
      "u",
    ).exec(plain(input));
    if (said && (said[2] || said[3])) {
      const whole = plain(input).replace(/ (?:tıkla|bas)$/u, "");
      return clean([said[1], whole.replace(new RegExp(kinds + "$", "u"), "")]);
    }
  }
  const click =
    /^(?:please )?(?:click|press)(?: on)?(?: the)? (.+?)(?: (?:button|link|tab|menu))?[.!?]*$/i.exec(
      input.trim(),
    );
  return click ? clean([click[1]]) : null;
}
// "The second link" and "this" need a look at the screen.
const vague =
  /^(?:(?:ilk|bir|iki|üç|son|şu|bu|o|here|there|this|that|it|first|second|third|last)(?:\s.*)?|(?:bu|şu|o|bura|şura|ora)(?:na|ya|ra)?|.*(?:inci|ıncı|uncu|üncü|nci|ncı)(?:\s.*)?|\d+)$/u;
function clean(names) {
  const good = [...new Set(names.map((name) => name.trim()))].filter(
    (name) => name.length > 1 && name.length <= 80 && !vague.test(name),
  );
  return good.length ? good : null;
}

// Resolves to the name of the control it pressed, or to nothing when it isn't
// sure. Anything that costs something goes the usual way, with its review.
function pressControl(names, { signal, run = spawn } = {}) {
  const file = path
    .join(__dirname, "press-control.py")
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
  return new Promise((resolve) => {
    const child = run("/usr/bin/python3", [file], {
      stdio: ["pipe", "pipe", "ignore"],
      timeout: 2000,
      signal,
    });
    let out = "";
    let name;
    child.on("error", () => resolve());
    child.stdin.on("error", () => {});
    child.stdout.on("data", (data) => {
      out += data;
      if (name !== undefined || !out.includes("\n")) return;
      try {
        const item = JSON.parse(out);
        name = item.name;
        const kind = cost({ action: "click", x: 0, y: 0 }, { item });
        child.stdin.end(kind || signal?.aborted ? "no\n" : "press\n");
      } catch {
        child.stdin.end("no\n");
      }
    });
    child.on("close", (code) => resolve(code === 0 ? name : undefined));
    child.stdin.write(JSON.stringify({ names }) + "\n");
  });
}
module.exports = { namedControl, pressControl };
