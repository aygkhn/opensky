// "One window only" with the real app on a throwaway Windows, Mac or X11 machine:
// turn it on, focus a window, open the bar with the real shortcut, type "use this window", then ask for something.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const exe = process.env.EXE || "", win = process.platform === "win32";
const dir = path.resolve(process.argv[2]); let failed = 0; const say = (ok, name, more = "") => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + name, more); };
let plan = [], pics = 0; const shots = path.resolve("shots"); fs.mkdirSync(shots, { recursive: true });
http.createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
  const all = b.match(/data:image\/jpeg;base64,([^"]+)/g) || []; if (all.length) fs.writeFileSync(path.join(shots, "ai-" + ++pics + ".jpg"), Buffer.from(all.at(-1).split(",")[1], "base64"));
  const steps = plan.shift()?.map((s) => ({ effect: "none", ...s })); res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ choices: [{ index: 0, finish_reason: steps ? "tool_calls" : "stop", message: steps ? { role: "assistant", content: null, tool_calls: [{ id: "c" + Date.now(), type: "function", function: { name: "desktop", arguments: JSON.stringify({ steps }) } }] } : { role: "assistant", content: "All finished." } }] })); }); }).listen(8765, "127.0.0.1");
async function page(port, match) { for (let i = 0; i < 80; i++) { await wait(500); const p = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.url.includes(match))).catch(() => null); if (!p) continue;
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0; return (expression) => new Promise((resolve) => { const mine = ++id; const f = (e) => { const m = JSON.parse(e.data); if (m.id !== mine) return; ws.removeEventListener("message", f); resolve(m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description); }; ws.addEventListener("message", f); ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); }); } throw Error("No page " + match); }
// One PowerShell that stays open, so that pressing a key doesn't take a second.
const ps = win && spawn("powershell", ["-NoProfile", "-Command", "-"], { stdio: ["pipe", "ignore", "inherit"] });
ps && ps.stdin.write("Add-Type -AssemblyName System.Windows.Forms\n");
const shortcut = () => win ? ps.stdin.write('[System.Windows.Forms.SendKeys]::SendWait("^ ")\n') : execFileSync("xdotool", ["key", "ctrl+space"]);
const helpers = () => { try { return execFileSync("tasklist", ["/FI", "IMAGENAME eq opensky-controls.exe", "/NH"]).toString().split("\n").filter((l) => l.includes("opensky-controls")).length; } catch { return -1; } };
(async () => {
  const electron = require("electron"); const data = fs.mkdtempSync(path.join(os.tmpdir(), "osky-"));
  fs.writeFileSync(path.join(data, "preferences.json"), JSON.stringify({ onboarded: true, automaticUpdates: false, provider: "custom", customBaseUrl: "http://127.0.0.1:8765/v1", models: { custom: "made-up" }, reviewMode: "never", asksLess: true, voice: false, shortcut: "Control+Space" }));
  const target = spawn(electron, [path.resolve("tmp-real/action-target.js"), "--remote-debugging-port=9444", "--force-renderer-accessibility", "--user-data-dir=" + fs.mkdtempSync(path.join(os.tmpdir(), "tgt-"))], { stdio: "ignore" });
  const t = await page(9444, "data:text/html"); await wait(1500);
  const app = spawn(exe || electron, [...(exe ? [] : [dir]), "--user-data-dir=" + data, "--remote-debugging-port=9333"], { stdio: "ignore", cwd: exe ? path.dirname(exe) : dir });
  const bar = await page(9333, "bar.html"); await wait(4000); console.log("app", exe || "source", await bar("prefs.version"));
  // The start opens the bar over the target. Closing it gives the keyboard back.
  const visible = () => bar("document.visibilityState"), hide = async () => { await bar("sky.send('hide')"); await wait(400); };
  const front = async () => { await t("window.focus();1"); return t("document.hasFocus()"); };
  console.log("turn on:", await bar('sky.invoke("set","oneWindow",true).then((p)=>p.oneWindow,(e)=>e.message)'), "helpers", win && helpers()); await wait(1000);
  const select = async (name, pause) => {
    await bar('closeSheet?.();closeSettings?.();hint="";1'); await hide(); if (win) ps.stdin.write(`(New-Object -ComObject WScript.Shell).AppActivate("Target")\n`); else execFileSync("xdotool", ["search", "--name", "^Target$", "windowactivate"]); await wait(700); const had = await front();
    const t0 = Date.now(); shortcut(); let opened = 0; while (Date.now() - t0 < 15000) { await wait(50); if (await bar("document.hasFocus()")) { opened = Date.now() - t0; break; } }
    await bar('hint="";1'); await wait(pause); await bar(`input.focus();input.value="use this window";$("command").requestSubmit();1`);
    let last = ""; const t1 = Date.now(); while (Date.now() - t1 < 12000) { await wait(100); last = await bar(`JSON.stringify([mode,$("sheet").hidden?"":$("sheet").innerText.slice(0,160),document.body.innerText.slice(0,200)])`); if (/Using this window only|Focus the window/.test(last)) break; }
    say(/Using this window only/.test(last), name, JSON.stringify({ targetHadFocus: had, barAfter: opened, answerAfter: Date.now() - t1, helpers: win && helpers(), last: last.slice(0, 220) })); return /Using this window only/.test(last);
  };
  const ask = async (name) => { plan = [[{ action: "type", text: "Aiko" }]]; await t("reset();document.getElementById('a').focus();1"); await wait(500); await bar(`closeSheet?.();show("idle");input.focus();input.value="Type my name";$("command").requestSubmit();1`); let last = ""; const t1 = Date.now(); while (Date.now() - t1 < 15000) { await wait(150); last = await bar(`JSON.stringify([mode,$("sheet").hidden?"":$("sheet").innerText.slice(0,160)])`); if (Date.now() - t1 > 1500 && /^\["(done|idle|paused|reply|note)/.test(last)) break; } const v = await t("$('a').value"); say(v === "Aiko", name, JSON.stringify({ v, last, took: Date.now() - t1 })); };
  if (await select("first time, typed at once", 0)) await ask("a request in the pinned window");
  for (let i = 0; i < 3; i++) await select("again " + i, 0);
  for (let i = 0; i < 3; i++) await select("after looking at the bar for 4 s " + i, 4000);
  if (win) { try { execFileSync("taskkill", ["/F", "/IM", "opensky-controls.exe"]); } catch {} await wait(500); if (await select("after the helper went away", 0)) { try { execFileSync("taskkill", ["/F", "/IM", "opensky-controls.exe"]); } catch {} await wait(500); await ask("a request after the helper went away"); } }
  console.log(failed ? failed + " FAILED" : "ALL PASSED"); app.kill(); target.kill(); ps?.kill(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
