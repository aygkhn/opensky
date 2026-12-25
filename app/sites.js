// Sites a person can open or search by name. The address is built here from
// their own words, never by the AI, and opens in the default browser.
const sites = {
  youtube: "https://www.youtube.com/",
  gmail: "https://mail.google.com/",
  google: "https://www.google.com/",
  "google drive": "https://drive.google.com/",
  drive: "https://drive.google.com/",
  "google haritalar": "https://www.google.com/maps",
  "google maps": "https://www.google.com/maps",
  "google takvim": "https://calendar.google.com/",
  "google çeviri": "https://translate.google.com/",
  "google translate": "https://translate.google.com/",
  "google dokümanlar": "https://docs.google.com/",
  "google docs": "https://docs.google.com/",
  github: "https://github.com/",
  gitlab: "https://gitlab.com/",
  chatgpt: "https://chatgpt.com/",
  claude: "https://claude.ai/",
  gemini: "https://gemini.google.com/",
  whatsapp: "https://web.whatsapp.com/",
  "whatsapp web": "https://web.whatsapp.com/",
  telegram: "https://web.telegram.org/",
  instagram: "https://www.instagram.com/",
  facebook: "https://www.facebook.com/",
  twitter: "https://x.com/",
  linkedin: "https://www.linkedin.com/",
  reddit: "https://www.reddit.com/",
  netflix: "https://www.netflix.com/",
  twitch: "https://www.twitch.tv/",
  spotify: "https://open.spotify.com/",
  wikipedia: "https://tr.wikipedia.org/",
  vikipedi: "https://tr.wikipedia.org/",
  amazon: "https://www.amazon.com.tr/",
  trendyol: "https://www.trendyol.com/",
  hepsiburada: "https://www.hepsiburada.com/",
  sahibinden: "https://www.sahibinden.com/",
  "ekşi sözlük": "https://eksisozluk.com/",
  outlook: "https://outlook.live.com/",
  notion: "https://www.notion.so/",
  figma: "https://www.figma.com/",
  "hava durumu": "https://www.google.com/search?q=hava+durumu",
  "e-devlet": "https://www.turkiye.gov.tr/",
};
const searches = {
  google: "https://www.google.com/search?q=",
  youtube: "https://www.youtube.com/results?search_query=",
  harita: "https://www.google.com/maps/search/",
  wikipedia: "https://tr.wikipedia.org/w/index.php?search=",
};
const engines = {
  google: "google",
  internet: "google",
  web: "google",
  youtube: "youtube",
  harita: "harita",
  haritalar: "harita",
  "google maps": "harita",
  wikipedia: "wikipedia",
  vikipedi: "wikipedia",
};
const site = (url) => ({ action: "site", url });

// A name from the list, or an address people say or type: example.com,
// example nokta com.
function siteNamed(name) {
  if (Object.hasOwn(sites, name)) return site(sites[name]);
  const address = name.replace(/ nokta /gu, ".");
  if (
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|dev|app|ai|co|me|tv|tr|gov|edu)$/.test(
      address,
    )
  )
    return site("https://" + address + "/");
}

// Google'da hava durumu ara, YouTube'da Barış Manço aç, internette ara: ...
function searchSite(text) {
  const where =
    "(google|internet|web|youtube|haritalar|harita|google maps|wikipedia|vikipedi)(?:'?(?:d[ae]|t[ae]|l[ae]rda))";
  const before = new RegExp(
    `^${where}n? (.+?) (ara|bul|aç|göster|oynat|çal)$`,
    "u",
  ).exec(text);
  const after =
    !before &&
    new RegExp(`^(.+?) ${where}n? (ara|bul|göster)$`, "u").exec(text);
  const [engine, said] = before
    ? [before[1], before[2]]
    : after
      ? [after[2], after[1]]
      : [];
  // Only an ending after an apostrophe is sure to be one: Ankara'yı.
  const words = said?.replace(/'[yn]?[ıiuü]$/u, "");
  if (!engine || !words || words.length > 200) return;
  // "Google'da yeni sekme aç" asks for a tab. Only a video site opens words.
  if (
    before &&
    ["aç", "oynat", "çal"].includes(before[3]) &&
    engine !== "youtube"
  )
    return;
  // Leave a second request in the sentence to the AI.
  if (
    / (?:ve|sonra|ardından) .*\p{L}+(?:ıp|ip|up|üp|la|le|aç|yaz)$/u.test(words)
  )
    return;
  return site(searches[engines[engine]] + encodeURIComponent(words));
}
module.exports = { siteNamed, searchSite };
