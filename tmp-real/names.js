// Which names Opensky gets from real windows, next to everything Windows itself lists. Nothing is clicked.
const { spawn, execFileSync, exec } = require("node:child_process"), fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { createAdapter } = require("../app/controls/windows"); const { controlMap, hints } = require("../app/controls/map");
const ps = (s) => { try { return execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", s], { maxBuffer: 1 << 26, timeout: 90000 }).toString(); } catch (e) { return "ERR " + String(e.stderr || e.message).slice(0, 400); } };
const dump = `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'; [void][N.W]::SetProcessDPIAware(); $r=[System.Windows.Automation.AutomationElement]::FromHandle([N.W]::GetForegroundWindow()); 'WINDOW '+$r.Current.Name+' | '+$r.Current.BoundingRectangle; $w=[System.Windows.Automation.TreeWalker]::ControlViewWalker; function V($e,$d){ if($d -gt 40){return}; $c=$w.GetFirstChild($e); while($c){ $i=$c.Current; $b=$i.BoundingRectangle; if(-not $i.IsOffscreen -and -not $b.IsEmpty){ ('{0}|{1}|{2}|{3},{4},{5},{6}|{7}' -f $d,$i.ControlType.ProgrammaticName.Replace('ControlType.',''),($i.Name -replace '[\\r\\n|]',' '),[int]$b.X,[int]$b.Y,[int]$b.Width,[int]$b.Height,$i.IsEnabled); V $c ($d+1)}; $c=$w.GetNextSibling($c)} }; V $r 0`;
const shot = (n) => ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${n}.png'); "$($b.Width)x$($b.Height)"`).trim();
async function look(title) {
  const size = shot("shots-" + title); const [w, h] = size.split("x").map(Number); console.log("\n### " + title, size);
  const adapter = createAdapter();
  for (let i = 0; i < 3; i++) { const t = Date.now(); const view = await adapter.snapshot({}); const ms = Date.now() - t;
    const items = view ? controlMap(view, { x: 0, y: 0, width: w || 1920, height: h || 1080 }) : []; const text = hints(items); const rows = text ? JSON.parse(text.slice(text.indexOf("[["))) : [];
    console.log("OPENSKY", ms, "ms, read", view?.controls?.length ?? null, "truncated", !!view?.truncated, "on screen", items.length, "sent", rows.length); if (i === 2) console.log("SENT", JSON.stringify(rows.map(([r, n]) => r + ":" + n)).slice(0, 5000)); }
  const all = dump_(); const kinds = {}; for (const l of all.slice(1)) { const [, k] = l.split("|"); kinds[k] = (kinds[k] || 0) + 1; }
  console.log(all[0], "KINDS", JSON.stringify(kinds)); console.log(all.slice(1).filter((l) => /\|(ListItem|TreeItem|DataItem|Button|SplitButton|TabItem|Hyperlink|MenuItem|CheckBox|RadioButton|Custom|Group|HeaderItem|Edit|ComboBox)\|[^|]/.test(l)).slice(0, 140).join("\n"));
}
const dump_ = () => ps(dump).trim().split(/\r?\n/);
(async () => {
  const front = (n) => ps(`(New-Object -ComObject WScript.Shell).AppActivate('${n}')`).trim();
  exec("start ms-settings:"); await wait(12000); console.log("front", front("Settings")); await wait(1500); await look("settings-home");
  exec("start ms-settings:display"); await wait(5000); front("Settings"); await wait(1000); await look("settings-display");
  ps("Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue");
  const page = `<!doctype html><title>Shop page</title><style>body{font:14px Arial}a,button{margin:4px}td{border:1px solid #ccc;padding:2px 8px}</style><nav>${["Home","Deals","Orders","Cart","Lists","Help"].map((n) => `<a href=#${n}>${n}</a>`).join("")}</nav><input placeholder=Search><button>Search</button><select><option>One<option>Two</select><table>${Array.from({ length: 24 }, (_, i) => `<tr><td>Item ${i + 1}<td><button>Edit ${i + 1}</button><button>Remove ${i + 1}</button><td><div role=button tabindex=0>Star ${i + 1}</div><td><a href=#d${i}>Details ${i + 1}</a></tr>`).join("")}</table>`;
  http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(page); }).listen(8099);
  const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].find(fs.existsSync);
  spawn(chrome, ["--no-first-run", "--no-default-browser-check", "--start-maximized", "--user-data-dir=" + path.resolve("chrome-data"), "http://127.0.0.1:8099/"], { stdio: "ignore", detached: true }); await wait(10000); console.log("front", front("Shop page")); await wait(1500); await look("chrome");
  exec("start notepad"); await wait(4000); front("Notepad"); await wait(800); await look("notepad"); exec("start explorer C:\\Windows"); await wait(4000); front("Windows"); await wait(800); await look("explorer");
  process.exit(0);
})().catch((e) => { console.log("FAILED", e.stack); process.exit(1); });
