// The address of a site the AI wants to open, or undefined. A page can try to
// make the AI carry words from the screen away in an address, so only a site,
// a page on it, or a Google search is taken. Everything else is typed, where
// the person can be asked first.
function siteAddress(text) {
  if (typeof text !== "string" || text.length > 300 || /\s/.test(text.trim()))
    return;
  const input = text.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^https:\/\//i.test(input)) return;
  let url;
  try {
    url = new URL(/^https:/i.test(input) ? input : "https://" + input);
  } catch {
    return;
  }
  if (url.username || url.password || url.port || url.hash) return;
  if (!/^(?:[a-z\d-]+\.)+[a-z][a-z\d-]+$/i.test(url.hostname)) return;
  // A program or a file, not a site.
  if (/\.(?:exe|msi|desktop|txt|pdf|png|jpe?g|docx?|xlsx?)$/.test(url.hostname))
    return;
  const search =
    url.origin + url.pathname === "https://www.google.com/search" &&
    [...url.searchParams.keys()].join() === "q";
  if (url.search && !search) return;
  return url.href;
}
module.exports = { siteAddress };
