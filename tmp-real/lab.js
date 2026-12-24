// Why does X11 typing lose a character? Types into a real window in different ways and counts.
// node lab.js <variant> <texts>: now | gap60 | pre<ms> (map all first, wait, then type) | preall<ms> (same, one xdotool for the whole text)
const net = require("node:net"), os = require("node:os"), fs = require("node:fs"), path = require("node:path");
const { spawn, execFileSync, execFile } = require("node:child_process");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const [, , variant, count] = process.argv; const N = +count;
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
async function x11() {
  const display = /:(\d+)/.exec(process.env.DISPLAY)[1]; let cookie = Buffer.alloc(0);
  try { const f = fs.readFileSync(process.env.XAUTHORITY); let at = 0; while (at < f.length) { at += 2; const r = []; for (let i = 0; i < 4; i++) { const n = f.readUInt16BE(at); r.push(f.subarray(at + 2, at + 2 + n)); at += 2 + n; } if (r[2].toString() === "MIT-MAGIC-COOKIE-1") cookie = r[3]; } } catch {}
  const s = net.connect("/tmp/.X11-unix/X" + display); let data = Buffer.alloc(0), want = null;
  const look = () => { if (!want) return; for (;;) { if (want.raw) { if (data.length < 8 || data.length < 8 + data.readUInt16LE(6) * 4) return; const w = want; want = null; const n = 8 + data.readUInt16LE(6) * 4, a = data.subarray(0, n); data = data.subarray(n); return w.ok(a); }
    if (data.length < 32) return; if (data[0] === 0) { console.log("X error", data[1], "op", data[10]); data = data.subarray(32); continue; } if (data[0] !== 1) { data = data.subarray(32); continue; }
    const n = 32 + data.readUInt32LE(4) * 4; if (data.length < n) return; const a = data.subarray(0, n); data = data.subarray(n); const w = want; want = null; return w.ok(a); } };
  s.on("data", (d) => { data = Buffer.concat([data, d]); look(); }); const ask = (b, raw) => new Promise((ok) => { want = { ok, raw }; s.write(b); look(); });
  const name = Buffer.from(cookie.length ? "MIT-MAGIC-COOKIE-1" : ""), h = Buffer.alloc(12); h.write("l"); h.writeUInt16LE(11, 2); h.writeUInt16LE(name.length, 6); h.writeUInt16LE(cookie.length, 8);
  const w = await ask(Buffer.concat([h, pad(name), pad(cookie)]), true); if (w[0] !== 1) throw Error("refused"); const min = w[34], max = w[35];
  const get = async () => { const b = Buffer.alloc(8); b[0] = 101; b.writeUInt16LE(2, 2); b[4] = min; b[5] = max - min + 1; const r = await ask(b), per = r[1], map = new Map(); for (let k = min; k <= max; k++) map.set(k, Array.from({ length: per }, (_, i) => r.readUInt32LE(32 + ((k - min) * per + i) * 4))); return map; };
  const set = (code, sym) => { const b = Buffer.alloc(16); b[0] = 100; b[1] = 1; b.writeUInt16LE(4, 2); b[4] = code; b[5] = 2; b.writeUInt32LE(sym, 8); b.writeUInt32LE(sym, 12); s.write(b); };
  const sync = async () => { const b = Buffer.alloc(4); b[0] = 43; b.writeUInt16LE(1, 2); await ask(b); }; return { get, set, sync };
}
const symbol = (c) => { const p = c.codePointAt(0); return p < 0x100 ? p : 0x1000000 + p; };
async function page(port, match) { for (let i = 0; i < 80; i++) { await wait(500); const p = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.url.includes(match))).catch(() => null); if (!p) continue;
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0; return (expression) => new Promise((resolve) => { const mine = ++id; const f = (e) => { const m = JSON.parse(e.data); if (m.id !== mine) return; ws.removeEventListener("message", f); resolve(m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description); }; ws.addEventListener("message", f); ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); }); } throw Error("No page"); }
const type = (text) => new Promise((ok, no) => { const c = execFile("xdotool", ["type", "--clearmodifiers", "--delay", "12", "--file", "-"], (e) => (e ? no(e) : ok())); c.stdin.end(text); });
(async () => {
  const electron = require(path.resolve("node_modules/electron")); const target = spawn(electron, [path.resolve("tmp-real/action-target.js"), "--remote-debugging-port=9444", "--user-data-dir=" + fs.mkdtempSync(path.join(os.tmpdir(), "tgt-"))], { stdio: "ignore" });
  const t = await page(9444, "data:text/html"); await wait(1500); const x = await x11(); const first = await x.get(); const free = [...first].filter(([, s]) => s.every((v) => !v)).map(([k]) => k).reverse(); console.log("free keys", free.length, "of", first.size, execFileSync("xdotool", ["version"]).toString().trim());
  await t(`window.keys=[];addEventListener("keydown",(e)=>keys.push([e.key,e.code,e.keyCode]),true);1`);
  const text = "aü é李b 😀—c “d” ßñ жあe €"; const known = new Set([...first.values()].flat()); const special = [...new Set(text)].filter((c) => !known.has(symbol(c)) && c !== " "); console.log("special", special.join(" "));
  const m = /^(preall|pre)(\d+)$/.exec(variant); let lost = 0, bad = 0; const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    await t("$('t').value='';$('t').focus();keys=[];1"); await wait(30);
    if (m) { special.forEach((c, k) => x.set(free[k], symbol(c))); await x.sync(); await wait(+m[2]); }
    if (m?.[1] === "preall") await type(text); else for (const c of text) { await type(c); await wait(variant === "gap60" ? 60 : 12); }
    let got = ""; for (let k = 0; k < 10; k++) { await wait(40); got = await t("$('t').value"); if (got === text) break; }
    if (m) { await wait(60); special.forEach((c, k) => x.set(free[k], 0)); await x.sync(); await wait(30); }
    if (got !== text) { bad++; const missing = [...text].length - [...got].length; lost += Math.max(1, missing); if (bad <= 12) console.log("LOST", JSON.stringify(got), JSON.stringify(JSON.parse(await t("JSON.stringify(keys)")).map((k) => k[0]).join("·"))); }
  }
  console.log("RESULT", variant, os.release().slice(0, 4), "texts", N, "wrong", bad, "characters lost", lost, "of", N * special.length, "ms per text", Math.round((Date.now() - t0) / N)); target.kill(); process.exit(0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
