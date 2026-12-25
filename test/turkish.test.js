const { test } = require("node:test");
const assert = require("node:assert/strict");
const { local } = require("../app/commands");
const {
  almost,
  almostSearch,
  finished,
  turkishCommand,
  turkishSite,
} = require("../app/turkish");
const { searchSite } = require("../app/sites");

const step = (text) => local(text, "tr", "linux");

test("everyday Turkish requests are built-in commands, however politely asked", () => {
  for (const [said, expected] of Object.entries({
    "Sekmeyi kapat": "primary+w",
    "Bu sekmeyi kapatır mısın?": "primary+w",
    "Kapattığım sekmeyi geri aç": "primary+shift+t",
    "Önceki sekmeye dön": "ctrl+shift+tab",
    "Üçüncü sekmeye geç": "primary+3",
    Kopyala: "primary+c",
    "Bunu kopyalar mısın": "primary+c",
    Yapıştır: "primary+v",
    "Geri al": "primary+z",
    Kaydet: "primary+s",
    "Sayfayı yenile": "primary+r",
    "Lütfen sayfayı yeniler misiniz?": "primary+r",
    "Sayfanın en altına git": "ctrl+end",
    "En üste çık": "ctrl+home",
    "Tam ekran yap": "f11",
    "Pencereyi küçült": "meta+h",
    "Pencereyi kapat": "alt+f4",
    "Diğer pencereye geç": "alt+tab",
  }))
    assert.deepEqual(step(said), { action: "press", text: expected }, said);
  assert.deepEqual(step("Biraz aşağı in"), { action: "scroll", dy: 200 });
  assert.deepEqual(step("Yukarı çık"), { action: "scroll", dy: -600 });
});

test("sound, media and other controls are fixed requests", () => {
  for (const [said, control, value] of [
    ["Sesi aç", "volume", 10],
    ["Sesi biraz kısar mısın?", "volume", -10],
    ["Sesi yüzde elli yap", "volume-to", 50],
    ["Sesi %30 yap", "volume-to", 30],
    ["Sesi 20'ye getir", "volume-to", 20],
    ["Parlaklığı yüzde yetmiş beş yap", "brightness-to", 75],
    ["Sesi kapat", "mute", true],
    ["Müziği durdurur musun", "media", "Pause"],
    ["Müziğe devam et", "media", "Play"],
    ["Şarkıyı geç", "media", "Next"],
    ["Bluetooth'u aç", "bluetooth", true],
    ["Sesi sonuna kadar aç", "volume-to", 100],
    ["Sonraki şarkıya geç", "media", "Next"],
    ["Ekranı kilitle", "lock", undefined],
    ["Saat kaç?", "time", undefined],
  ])
    assert.deepEqual(
      turkishCommand(said),
      { action: "system", control, value },
      said,
    );
  assert.equal(turkishCommand("Sesi yüzde beş yüz yap"), undefined);
});

test("“biraz daha” goes on with the last scroll, and means nothing without one", () => {
  const { LocalCommands } = require("../app/commands");
  const commands = new LocalCommands(() => 0);
  assert.equal(commands.peek("Biraz daha", "tr"), undefined);
  commands.completed({ action: "scroll", dy: -600 });
  assert.deepEqual(commands.peek("Biraz daha", "tr"), {
    action: "scroll",
    dy: -200,
  });
});

test("sites open and search by name, with the words escaped", () => {
  const url = (text) => (turkishCommand(text) ?? turkishSite(text))?.url;
  assert.equal(url("YouTube'u aç"), "https://www.youtube.com/");
  assert.equal(url("trendyol.com'a git"), "https://trendyol.com/");
  assert.equal(
    url("Google'da hava durumu ara"),
    "https://www.google.com/search?q=hava%20durumu",
  );
  assert.equal(
    url("YouTube'da Barış Manço aç"),
    "https://www.youtube.com/results?search_query=bar%C4%B1%C5%9F%20man%C3%A7o",
  );
  assert.equal(
    url("Google'da a&b=c#d ara"),
    "https://www.google.com/search?q=a%26b%3Dc%23d",
  );
  for (const text of [
    "Google'da yeni sekme aç",
    "file:///etc/passwd aç",
    "javascript:alert(1) aç",
    "Google'da kedi ara ve ilk sonucu aç",
    "bilinmeyensite aç",
  ])
    assert.equal(url(text), undefined, text);
});

test("a command that speech recognition got almost right still counts", () => {
  assert.equal(almost("Kaydıt."), "press primary+s");
  assert.equal(almost("Henceleyi küçült"), "press meta+h");
  assert.equal(almost("Syfayı yenile"), "press primary+r");
  assert.deepEqual(almost("Ses ikiz."), {
    action: "system",
    control: "volume",
    value: -10,
  });
});

test("two ways to say one command never count as two, and a short verb never turns into its opposite", () => {
  assert.deepEqual(almost("Sese aç"), {
    action: "system",
    control: "volume",
    value: 10,
  });
  assert.equal(almost("Sesi eş"), undefined);
  assert.equal(almost("Sifonun en altına git"), "scroll to the bottom");
  assert.equal(almost("Listeyi en alta taşı"), undefined);
});

test("a search whose verb was swallowed is still a search", () => {
  assert.equal(
    almostSearch("Google'da hava durmara")?.url,
    "https://www.google.com/search?q=hava%20durm",
  );
  assert.equal(
    almostSearch("YouTube'e de Barış Manço aç")?.url,
    searchSite("youtube'da barış manço aç").url,
  );
  for (const text of ["Google'da ilk sonuca tıkla", "Google'da bunu sil"])
    assert.equal(almostSearch(text), undefined, text);
});

test("other sentences stay with the AI, and the opposite is never taken for a command", () => {
  for (const text of [
    "sekmeyi kapatma",
    "kaydetme",
    "hepsini sil",
    "tüm sekmeleri kapat",
    "bilgisayarı kapat",
    "kaydet ve kapat",
    "sayfayı kapat",
    "dosyayı sil",
    "mesajı gönder",
    "şarkıyı indir",
    "sepete ekle",
    "satın al",
    "ikinci linke tıkla",
    "bu sayfada ne yazıyor",
    "şu yazıyı özetle",
    "resmi büyüt",
  ]) {
    assert.equal(turkishCommand(text), undefined, text);
    assert.equal(almost(text), undefined, text);
  }
});

test("a Turkish sentence is over at its verb", () => {
  for (const text of [
    "Şu yazıyı özetle",
    "Bu sayfada ne yazıyor?",
    "Bana yardım eder misin",
  ])
    assert.equal(finished(text), true, text);
  for (const text of [
    "Ahmet'e toplantının",
    "Bu yazıyı",
    "Şu dosyayı alıp",
    "Özetle",
  ])
    assert.equal(finished(text), false, text);
});

test("Chrome is Chrome however Whisper spells it", () => {
  for (const said of [
    "Chrome aç",
    "Krom aç.",
    "Krom'u aç",
    "Kromu açar mısın?",
    "Crome aç",
    "Google Chrome'u aç",
  ])
    assert.deepEqual(step(said), { action: "open", text: "chrome" }, said);
});

// Heard by Whisper from a real speaker over a noisy laptop microphone.
test("what Whisper really heard still does what was said", () => {
  const weather = turkishCommand("hava durumu nasıl");
  assert.match(weather.url, /hava\+durumu/);
  for (const said of ["Hava durumu nasıldı?", "Havad yurumu nasır."])
    assert.deepEqual(almost(said), weather, said);
  assert.equal(almost("Pil durumu nasıl").control, "battery");
  for (const said of ["Sisi aç.", "Sesli aç.", "Sizi aç."])
    assert.equal(almost(said)?.control, "volume", said);
  assert.deepEqual(step("Tarayıcı aç."), { action: "open", text: "browser" });
});

test("the size of the disk is a built-in answer", () => {
  for (const said of [
    "Disk boyutu göster",
    "Diskin boyutunu göster",
    "Diskte ne kadar yer var?",
    "Disk durumu",
  ])
    assert.deepEqual(
      turkishCommand(said),
      { action: "system", control: "disk", value: undefined },
      said,
    );
  // Whisper's own words for it.
  assert.equal(almost("Disco boyutu göster")?.control, "disk");
  assert.equal(almost("Diskoyu aç"), undefined);
});
