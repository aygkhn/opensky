// Turkish names for the built-in commands. Each one stands for a whole English
// command, so it gets the same checks and nothing here can add an action.
const commands = {
  "ekran görüntüsü al": "screenshot",
  "ekran resmi al": "screenshot",
  tıkla: "click",
  "yeni sekme": "new tab",
  "yeni sekme aç": "new tab",
  "sonraki sekme": "next tab",
  "sonraki sekmeye geç": "next tab",
  "geri git": "go back",
  "geri dön": "go back",
  "tümünü seç": "select all",
  "hepsini seç": "select all",
  yakınlaştır: "zoom in",
  "enter'a bas": "press enter",
  "enter tuşuna bas": "press enter",
  "escape'e bas": "press escape",
  "escape tuşuna bas": "press escape",
  "sayfa aşağı": "page down",
  "sayfa yukarı": "page up",
};
// What someone opens, without its ending: takvimi, Chrome'u, belgelerimi.
const names = {
  takvim: "calendar",
  posta: "mail",
  "e-posta": "mail",
  notlar: "notes",
  dosyalar: "files",
  "dosya yöneticisi": "files",
  ayarlar: "settings",
  müzik: "music",
  müziğ: "music",
  kamera: "camera",
  masaüstü: "desktop",
  indirilenler: "downloads",
  belgeler: "documents",
  resimler: "pictures",
  videolar: "videos",
  chrome: "chrome",
  spotify: "spotify",
  slack: "slack",
  discord: "discord",
};
const endings = [
  /'?[yn]?[ıiuü]$/u,
  // Speech often hears “ayarlara aç” for “ayarları aç”.
  /'?[yn]?[ae]$/u,
  /(?:ım|im|um|üm)[ıiuü]$/u,
  / klasörünü$/u,
  / uygulamasını$/u,
];

// JavaScript lowers İ to an i and a separate dot, and I to a dotted i.
const lower = (text) =>
  text
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replaceAll("’", "'")
    .replace(/[.!?]+$/u, "")
    .replace(/\s+/gu, " ")
    .trim();

function turkishCommand(input) {
  const text = lower(input).replace(/^lütfen /u, "");
  if (Object.hasOwn(commands, text)) return commands[text];
  const what = /^(.+) aç$/u.exec(text)?.[1];
  if (!what) return;
  // Take off one ending at most, so an unknown name never becomes a known one.
  for (const name of [what, ...endings.map((end) => what.replace(end, ""))])
    if (Object.hasOwn(names, name)) return "open " + names[name];
}

module.exports = { turkishCommand };
