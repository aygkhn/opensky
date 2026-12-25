// Turkish names for the built-in commands. Each one stands for a whole English
// command, or for one of the fixed controls in system.js or a site in sites.js.
// It gets the same checks, and nothing here can add an action.
const { isDeepStrictEqual } = require("node:util");
const { siteNamed, searchSite } = require("./sites");

// JavaScript lowers İ to an i and a separate dot, and I to a dotted i.
const lower = (text) =>
  text
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replaceAll("’", "'")
    .replace(/(?<=\p{L}),/gu, "")
    .replace(/[.!?…]+$/u, "")
    .replace(/\s+/gu, " ")
    .trim();

// How people ask politely, down to the plain verb: açar mısın, açabilir misin,
// açsana, açıver and açın all become aç.
const verbs = {
  aç: "aç(?:ar|abilir|ıver|sana|ın)?",
  kapat: "kapa(?:t|tır|tabilir|tıver|tsana|tın)?",
  geç: "geç(?:er|ebilir|iver|sene|in)?",
  git: "(?:git|gider|gidebilir|gidiver|gitsene|gidin)",
  dön: "dön(?:er|ebilir|üver|sene|ün)?",
  in: "in(?:er|ebilir|iver|sene)?",
  çık: "çık(?:ar|abilir|ıver|sana|ın)?",
  kaydır: "kaydır(?:ır|abilir|ıver|sana|ın)?",
  al: "al(?:ır|abilir|ıver|sana|ın)?",
  yap: "yap(?:ar|abilir|ıver|sana|ın)?",
  bas: "bas(?:ar|abilir|ıver|sana|ın)?",
  ara: "ara(?:r|yabilir|yıver|sana|yın|t)?",
  bul: "bul(?:ur|abilir|uver|sana|un)?",
  göster: "göster(?:ir|ebilir|iver|sene|in)?",
  kopyala: "kopyala(?:r|yabilir|yıver|sana|yın)?",
  yapıştır: "yapıştır(?:ır|abilir|ıver|sana|ın)?",
  kaydet: "kayde(?:t|der|debilir|diver|tsene|din)",
  yenile: "yenile(?:r|yebilir|yiver|sene|yin)?",
  artır: "ar(?:t|tt)ır(?:ır|abilir|ıver|sana|ın)?",
  yükselt: "yükselt(?:ir|ebilir|iver|sene|in)?",
  azalt: "azalt(?:ır|abilir|ıver|sana|ın)?",
  düşür: "düşür(?:ür|ebilir|üver|sene|ün)?",
  kıs: "kıs(?:ar|abilir|ıver|sana|ın)?",
  durdur: "durdur(?:ur|abilir|uver|sana|un)?",
  duraklat: "duraklat(?:ır|abilir|ıver|sana|ın)?",
  oynat: "oynat(?:ır|abilir|ıver|sana|ın)?",
  çal: "çal(?:ar|abilir|ıver|sana|ın)?",
  kilitle: "kilitle(?:r|yebilir|yiver|sene|yin)?",
  küçült: "küçült(?:ür|ebilir|üver|sene|ün)?",
  büyüt: "büyüt(?:ür|ebilir|üver|sene|ün)?",
  tıkla: "tıkla(?:r|yabilir|yıver|sana|yın)?",
  seç: "seç(?:er|ebilir|iver|sene|in)?",
};
const polite = Object.entries(verbs).map(([verb, forms]) => [
  new RegExp(`(?<=^|\\s)${forms}(?: m[ıiuü]s[ıiuü]n(?:[ıiuü]z)?)?$`, "u"),
  verb,
]);
const filler =
  /^(?:hey |hadi |haydi |lütfen |şimdi |hemen |bana |bir zahmet |rica etsem |bi |tamam |peki )+/u;
function plain(input) {
  let text = lower(input)
    .replace(/^(?:hey )?(?:open ?sky|açık gökyüzü) /u, "")
    .replace(filler, "")
    .replace(/ (?:lütfen|hemen|şimdi|bakalım|artık)$/u, "");
  for (const [forms, verb] of polite) {
    const next = text.replace(forms, verb);
    if (next !== text || forms.test(text)) return next;
  }
  return text;
}

// {a|b} stands for either word, and a part in brackets can be left out.
function expand(pattern) {
  const choice = /[({]([^(){}]*)[)}]/u.exec(pattern);
  if (!choice) return [pattern.replace(/\s+/gu, " ").trim()];
  const options = choice[1].split("|");
  if (choice[0].startsWith("(")) options.push("");
  return options.flatMap((option) =>
    expand(
      pattern.slice(0, choice.index) +
        option +
        pattern.slice(choice.index + choice[0].length),
    ),
  );
}
const system = (control, value) => ({ action: "system", control, value });
const down = "{aşağı|aşağıya}";
const up = "{yukarı|yukarıya}";
const goes = "{kaydır|git|in|çık}";
const goTo = "( {geç|git|dön|aç})";
const louder = "{artır|yükselt|aç|çoğalt}";
const quieter = "{kıs|azalt|düşür}";
const patterns = {
  screenshot: "{ekran görüntüsü|ekran resmi|ekranın görüntüsünü}( al)",
  click: "tıkla",
  "right click": "sağ tıkla",
  "double click": "çift tıkla",
  "new tab": "(bir )yeni {sekme|sekmeye}( {aç|geç})",
  "press primary+n": "(bir )yeni pencere( aç)",
  "press primary+w": "{(bu )sekmeyi|(açık )sekmeyi|sekme} kapat",
  "reopen closed tab":
    "{kapatılan|kapattığım|kapanan|son kapatılan|son kapattığım} sekmeyi( geri)( tekrar) {aç|getir}",
  "next tab": `{sonraki|diğer|öbür|yandaki|sağdaki} {sekme|sekmeye}${goTo}`,
  "previous tab": `{önceki|bir önceki|soldaki} {sekme|sekmeye}${goTo}`,
  "last tab": `{son|en son} {sekme|sekmeye}${goTo}`,
  "go back": "{(bir önceki |önceki )sayfaya {git|dön}|geri|geri {git|dön|gel}}",
  "go forward": "{ileri|ileri git|sonraki sayfaya {git|geç}}",
  "press primary+r":
    "{(bu )(sayfayı )yenile|tekrar yükle|sayfayı tekrar yükle}",
  "address bar": "{adres çubuğu|adres çubuğuna {git|geç|tıkla}}",
  "find on page": "{bul|sayfada {bul|ara}|sayfa içinde ara}",
  "select all": "{tümünü|hepsini|her şeyi} seç",
  "copy selection":
    "{(bunu |şunu )kopyala|{seçimi|seçileni|seçili metni|seçili olanı|seçili yeri} kopyala}",
  "press primary+v": "(bunu |buraya |şuraya )yapıştır",
  "press primary+x": "{bunu|seçimi|seçileni|seçili metni} kes",
  "press primary+z": "{geri al|(bunu |son işlemi |yaptığımı )geri al}",
  "press primary+shift+z": "{yinele|ileri al|geri aldığımı yinele}",
  "press primary+s": "(bunu |dosyayı |belgeyi |sayfayı )kaydet",
  "press primary+p": "(bunu |sayfayı |belgeyi )yazdır",
  "bold the selection": "{seçimi|seçileni|yazıyı|metni|bunu} kalın yap",
  "italicize the selection": "{seçimi|seçileni|yazıyı|metni|bunu} italik yap",
  "underline the selection": "{seçimin|yazının|bunun} altını çiz",
  "zoom in": "{(sayfayı |ekranı )yakınlaştır|yazıları büyüt|(sayfayı )büyüt}",
  "zoom out": "{(sayfayı |ekranı )uzaklaştır|yazıları küçült|(sayfayı )küçült}",
  "reset zoom": "{normal boyut|yakınlaştırmayı sıfırla|normal boyuta dön}",
  "press enter": "{enter'a|entere|enter tuşuna|giriş tuşuna} bas",
  "press escape": "{escape'e|esc'ye|escape tuşuna|esc tuşuna} bas",
  "press tab": "{tab'a|tab tuşuna} bas",
  "press space": "{boşluğa|boşluk tuşuna} bas",
  "page down": "{sayfa aşağı|bir sayfa aşağı( {in|kaydır|git})}",
  "page up": "{sayfa yukarı|bir sayfa yukarı( {çık|kaydır|git})}",
  "scroll down a little": `{biraz|azıcık|birazcık} ${down}( ${goes})`,
  "scroll up a little": `{biraz|azıcık|birazcık} ${up}( ${goes})`,
  "scroll down": `(sayfayı |ekranı |biraz daha |daha )${down}( ${goes})`,
  "scroll up": `(sayfayı |ekranı |biraz daha |daha )${up}( ${goes})`,
  "scroll to the bottom":
    "{(sayfanın )en {altına|sonuna|aşağısına}( {git|in|kaydır})|en {alta|aşağı|aşağıya|sona}( {git|in|kaydır})|sayfanın {sonuna|altına}( {git|in})}",
  "scroll to the top":
    "{(sayfanın )en {üstüne|başına|yukarısına}( {git|çık|kaydır|dön})|en {üste|yukarı|yukarıya|başa}( {git|çık|kaydır|dön})|sayfanın {başına|üstüne}( {git|çık|dön})|başa dön}",
  "switch apps":
    "{{diğer|önceki|öbür} {pencereye|uygulamaya|programa}( {geç|dön|git})|{pencere|uygulama|program} değiştir}",
  "press meta+h":
    "{(bu )pencereyi|bunu|uygulamayı|programı} {küçült|gizle|simge durumuna küçült}",
  "press meta+up": "{(bu )pencereyi|uygulamayı|programı} {büyüt|tam boyut yap}",
  "press meta+down": "{(bu )pencereyi} {eski boyutuna getir|geri küçült}",
  "press meta+left":
    "{(bu )pencereyi} {sola|sol tarafa} {al|yasla|yerleştir|koy}",
  "press meta+right":
    "{(bu )pencereyi} {sağa|sağ tarafa} {al|yasla|yerleştir|koy}",
  "press f11": "{tam ekran|tam ekran yap|tam ekrana geç|tam ekrandan çık}",
  "press alt+f4": "{(bu )pencereyi|(bu )uygulamayı|(bu )programı} kapat",
};
const controls = [
  [
    system("volume", 10),
    `{(bilgisayarın )sesini|(bilgisayarın )sesi}( biraz| biraz daha| daha) ${louder}`,
  ],
  [system("volume", 10), "{sesi aç|ses aç|sesi arttır}"],
  [
    system("volume", -10),
    `{(bilgisayarın )sesini|(bilgisayarın )sesi}( biraz| biraz daha| daha) ${quieter}`,
  ],
  [
    system("mute", true),
    "{sesi kapat|sesi kes|sessize al|sesi sessize al|bilgisayarı sessize al}",
  ],
  [
    system("mute", false),
    "{sesi geri aç|sessizden çık|sessizden çıkar|sesi tekrar aç}",
  ],
  [
    system("media", "Pause"),
    "{(müziği |videoyu |şarkıyı )duraklat|{müziği|videoyu|şarkıyı|filmi} durdur|müziği {kapat|kes}}",
  ],
  [
    system("media", "Play"),
    "{(müziği |videoyu |şarkıyı )oynat|{müziği|videoyu|şarkıyı|filmi} başlat|{müziğe|videoya|şarkıya|filme} devam et|müzik çal}",
  ],
  [
    system("volume-to", 100),
    "sesi {sonuna kadar aç|sonuna kadar yükselt|en yükseğe getir|fulle}",
  ],
  [system("wifi", true), "{wifi|wi-fi|kablosuz}{'yi|'ı|yi|ı|} aç"],
  [system("wifi", false), "{wifi|wi-fi|kablosuz}{'yi|'ı|yi|ı|} kapat"],
  [system("bluetooth", true), "bluetooth{'u|u|} aç"],
  [system("bluetooth", false), "bluetooth{'u|u|} kapat"],
  [
    system("media", "Next"),
    "{{sonraki|sıradaki|diğer} {şarkı|şarkıya|parça|parçaya}( geç)|{şarkıyı|parçayı|müziği} {geç|değiştir|atla}}",
  ],
  [
    system("media", "Previous"),
    "{önceki|bir önceki} {şarkı|şarkıya|parça|parçaya}( {geç|dön})",
  ],
  [
    system("brightness", 10),
    `(ekran )parlaklığı{|nı}( biraz| biraz daha| daha) ${louder}`,
  ],
  [
    system("brightness", -10),
    `(ekran )parlaklığı{|nı}( biraz| biraz daha| daha) ${quieter}`,
  ],
  [system("lock"), "{ekranı|bilgisayarı|oturumu} kilitle"],
  [
    system("dark", true),
    "{karanlık|koyu|gece} {modu|moda|temayı|temaya} {aç|geç}",
  ],
  [
    system("dark", false),
    "{{karanlık|koyu|gece} {modu|temayı} kapat|{açık|aydınlık} {moda|temaya} geç}",
  ],
  [
    system("quiet", true),
    "{rahatsız etmeyi aç|rahatsız etme modunu aç|bildirimleri {kapat|sustur}}",
  ],
  [
    system("quiet", false),
    "{rahatsız etmeyi kapat|rahatsız etme modunu kapat|bildirimleri aç}",
  ],
  [system("time"), "{saat kaç|saat kaç oldu|saati söyle}"],
  [
    system("date"),
    "{bugün günlerden ne|bugün ayın kaçı|bugün hangi gün|tarih ne|bugünün tarihi ne}",
  ],
  [
    system("battery"),
    "{şarj|pil} {kaç|ne kadar|durumu|yüzde kaç|durumu nasıl|ne kadar kaldı}",
  ],
  [
    system("disk"),
    "{disk|diskin|sabit disk|depolama} {boyutu|boyutu ne kadar|boyutunu göster|boyutu göster|durumu|durumunu göster|alanı|alanı ne kadar|alanını göster|ne kadar dolu|doluluğu|boş alanı}",
  ],
  [
    system("disk"),
    "{diskte|depolamada} {ne kadar yer var|ne kadar yer kaldı|kaç gb boş|kaç gb kaldı|boş yer ne kadar}",
  ],
  [
    siteNamed("hava durumu"),
    "{hava|bugün hava} {durumu|durumu nasıl|durumu ne|nasıl}",
  ],
];
const known = new Map();
for (const [command, pattern] of [...controls, ...Object.entries(patterns)])
  for (const phrase of expand(pattern))
    if (!known.has(plain(phrase))) known.set(plain(phrase), command);

// Speech recognition writes b for p and e for i. Letters that sound alike
// count as one, so "Ses ikiz" is one step from "sesi kıs".
const alike = {
  ı: "i",
  ü: "u",
  ö: "o",
  ş: "s",
  ç: "c",
  ğ: "",
  z: "s",
  d: "t",
  b: "p",
  g: "k",
  "'": "",
  " ": "",
  "-": "",
  w: "v",
  q: "k",
  x: "ks",
  â: "a",
  î: "i",
};
const sound = (text) =>
  [...text]
    .map((letter) => alike[letter] ?? letter)
    .join("")
    .replace(/(.)\1+/gu, "$1");
function distance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] !== b[j - 1]),
      );
    if (Math.min(...next) > limit) return limit + 1;
    row = next;
  }
  return row[b.length];
}
const last = (text) => text.slice(text.lastIndexOf(" ") + 1);
const sounds = [...known].map(([phrase, command]) => [
  sound(phrase),
  command,
  last(phrase),
]);
// A clearly heard verb is never taken for another: "hepsini sil" isn't
// "hepsini seç".
const heardVerb =
  /^(?:sil|gönder|oku|yaz|taşı|paylaş|indir|yükle|ekle|çevir|özetle|söyle|anlat|değiştir|düzelt|temizle|başlat|iptal|et|ol|ver|koy|tut|bırak|ayır|birleştir|adlandır|sırala|filtrele)$/u;
// The one command these words almost say. When two commands are about as close,
// it's neither. Short words are too easily something else.
const same = (a, b) => a === b || isDeepStrictEqual(a, b);
function almost(input) {
  const text = plain(input);
  // "Sifonun en altına git": the end says enough.
  const edge =
    /^(?:\S+ )?(en (?:alta|altına|üste|üstüne|başa|sona) (?:git|in|çık))$/u.exec(
      text,
    );
  const end = edge && turkishCommand(edge[1]);
  if (end) return end;
  // "Kapatma" is one letter from "kapat" and means the opposite.
  if (/(?:m[ae]|m[ae]y[ıi]n|m[ae]s[ıi]n)$/u.test(text)) return;
  const heard = sound(text);
  if (heard.length < 6 || heard.length > 40) return;
  const limit = Math.min(3, Math.floor(heard.length / 5));
  let best = limit + 1;
  let second = best + 1;
  let found;
  const verb = last(text);
  const sure = heardVerb.test(verb) || Object.hasOwn(verbs, verb);
  for (const [said, command, ending] of sounds) {
    if (sure && ending !== verb) continue;
    // "Sesi eş" was "sesi aç". A word that short can't have been "kes".
    if (verb.length < 3 && ending.length > 2) continue;
    const far = distance(heard, said, limit + 1);
    if (far < best) {
      if (found !== undefined && !same(found, command)) second = best;
      best = far;
      found = command;
    } else if (!same(command, found) && far < second) second = far;
  }
  if (best <= limit && second > best) return found;
}

// What someone opens, without its ending: takvimi, Chrome'u, belgelerimi.
const names = {
  takvim: "calendar",
  posta: "mail",
  mail: "mail",
  mailler: "mail",
  "e-posta": "mail",
  notlar: "notes",
  dosyalar: "files",
  "dosya yöneticisi": "files",
  tarayıcı: "browser",
  internet: "browser",
  ayarlar: "settings",
  müzik: "music",
  müziğ: "music",
  kamera: "camera",
  masaüstü: "desktop",
  indirilenler: "downloads",
  indirdiklerim: "downloads",
  belgeler: "documents",
  resimler: "pictures",
  fotoğraflar: "pictures",
  videolar: "videos",
  chrome: "chrome",
  "google chrome": "chrome",
  // How Whisper writes it when it hears a Turkish speaker.
  krom: "chrome",
  kırom: "chrome",
  chrom: "chrome",
  crome: "chrome",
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
const stems = (what) => [
  what,
  ...endings
    .map((end) => what.replace(end, ""))
    .filter((stem) => stem !== what),
];

const ordinal = {
  ilk: 1,
  birinci: 1,
  ikinci: 2,
  üçüncü: 3,
  dördüncü: 4,
  beşinci: 5,
  altıncı: 6,
  yedinci: 7,
  sekizinci: 8,
  dokuzuncu: 9,
};
const tens = {
  on: 10,
  yirmi: 20,
  otuz: 30,
  kırk: 40,
  elli: 50,
  altmış: 60,
  yetmiş: 70,
  seksen: 80,
  doksan: 90,
  yüz: 100,
  sıfır: 0,
};
const units = {
  bir: 1,
  iki: 2,
  üç: 3,
  dört: 4,
  beş: 5,
  altı: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
};
function percent(text) {
  if (/^\d{1,3}$/.test(text)) return Number(text) <= 100 ? Number(text) : null;
  const [ten, unit, rest] = text.split(" ");
  if (rest !== undefined) return null;
  if (unit === undefined) return tens[ten] ?? units[ten] ?? null;
  return ten in tens && tens[ten] < 100 && unit in units
    ? tens[ten] + units[unit]
    : null;
}

// Requests with a part of the person's own in them.
function open(text) {
  const tab = /^(\p{L}+|\d)\.? sekme(?:ye)?(?: (?:geç|git|aç|dön))?$/u.exec(
    text,
  );
  const nth = tab && (ordinal[tab[1]] ?? Number(tab[1]));
  if (nth >= 1 && nth <= 9) return "tab " + nth;
  const level =
    /^(sesi?|(?:ekran )?parlaklı(?:k|ğı|ğını)) ?(?:yüzde |%)?(.+?)(?:['y]?[aeıiuü]|'?y[ae])? ?(?:yap|getir|ayarla|al|çıkar|indir)?$/u.exec(
      text.replace(/%\s*/u, "yüzde ").replace("yüzde yüzde", "yüzde"),
    );
  if (level && /yüzde|%|\d| (?:yap|getir|ayarla)$/u.test(text)) {
    const words = /(?:yüzde |%)?((?:\d{1,3})|(?:\p{L}+(?: \p{L}+)?))$/u.exec(
      text
        .replace(/^(?:sesi?|(?:ekran )?parlaklı(?:k|ğı|ğını)) /u, "")
        .replace(/ (?:yap|getir|ayarla|al|çıkar|indir)$/u, "")
        .replace(/(\d)'?[yn]?[aeıiuü]$/u, "$1"),
    );
    const amount = words && percent(words[1].replace(/^yüzde /u, ""));
    if (Number.isInteger(amount))
      return system(
        text.startsWith("ses") ? "volume-to" : "brightness-to",
        amount,
      );
  }
  return searchSite(text);
}

function turkishCommand(input) {
  const text = plain(input);
  if (known.has(text)) return known.get(text);
  const found = open(text);
  if (found) return found;
  const what = /^(.+?)(?: (?:uygulamasını|programını))? aç$/u.exec(text)?.[1];
  if (!what) return;
  // Take off one ending at most, so an unknown name never becomes a known one.
  for (const name of stems(what))
    if (Object.hasOwn(names, name)) return "open " + names[name];
}
// "YouTube'u aç", once no installed program has that name.
function turkishSite(input) {
  const what =
    /^(.+?)(?: (?:sitesini|sayfasını|sitesine|sayfasına))? (?:aç|git|gir)$/u.exec(
      plain(input),
    )?.[1];
  if (!what) return;
  for (const name of stems(what)) {
    const url = siteNamed(name);
    if (url) return url;
  }
}

// Turkish ends a sentence with its verb, so these words are the end of one.
const closed =
  /(?:^|\s)(?:m[ıiuü](?:s[ıiuü]n(?:[ıiuü]z)?|y[ıiuü]m|dır|dir)?|ne|nedir|kim|kaç|nerede|nasıl|neden|var|yok|istiyorum|lazım|\p{L}+(?:ıyor|iyor|uyor|üyor|ıyorum|iyorum|uyorum|üyorum)|aç|kapat|yaz|söyle|göster|tıkla|bul|ara|özetle|çevir|gönder|taşı|sil|oku|anlat|açıkla|ekle|değiştir|düzelt|hazırla|oluştur|yap|koy|seç|git|geç|getir|cevapla|yanıtla|işaretle|indir|yükle|kopyala|yapıştır|kaydet|başlat|durdur|paylaş|listele|karşılaştır|hesapla)$/u;
const finished = (input) => {
  const text = plain(input);
  return text.includes(" ") && closed.test(text);
};

// The one brand name these words sound like: "Tirefobu aç" for Firefox. The
// names are of installed programs, so a wrong guess only opens a window.
function almostNamed(input, brands) {
  const what = /^(.+) aç$/u.exec(plain(input))?.[1];
  const heard = what && sound(what);
  if (!heard || heard.length < 6) return;
  const limit = Math.min(4, Math.floor(heard.length / 2.6));
  const near = brands
    .map((name) => {
      const said = sound(lower(name));
      const forms = ["", "i", "u", "yi", "yu"].map((end) =>
        distance(heard, said + end, limit),
      );
      return [Math.min(...forms), name, said.length];
    })
    .filter(([far, , length]) => far <= limit && length >= 5)
    .sort(([a], [b]) => a - b);
  if (near.length && !(near[1]?.[0] <= near[0][0] + 1)) return near[0][1];
}

// "Biraz daha", once a scroll went well.
const again = (input) =>
  /^(?:(?:biraz |bir |az )?daha|daha fazla|tekrar|devam et|yine)$/u.test(
    plain(input),
  );

// "Google'da hava durmara": the verb melted into the word before it. What is
// left is still a search, unless it asks for something else.
function almostSearch(input) {
  const text = plain(input).replace(
    /^(google|youtube)'?[eu] d([ae]) /u,
    "$1'd$2 ",
  );
  const said = /^(google|youtube)'?(?:d[ae]|t[ae]) (.{3,80})$/u.exec(text);
  if (!said) return;
  // "YouTube'e de Barış Manço aç" is a video. "Google'da ilkini aç" may not be.
  const whole = searchSite(text);
  if (whole) return whole;
  if (heardVerb.test(last(text)) || finished(text)) return;
  if (Object.hasOwn(verbs, last(text))) return;
  return searchSite(`${said[1]}'da ${said[2].replace(/ar[ae]?$/u, "")} ara`);
}

module.exports = {
  again,
  almost,
  almostNamed,
  almostSearch,
  finished,
  plain,
  turkishCommand,
  turkishSite,
};
