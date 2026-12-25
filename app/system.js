// Fixed controls of a Linux desktop: sound, media, brightness, lock and a few
// facts. Only a person's own words reach them, and no words become part of a
// command. Every program below gets its arguments from this file.
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const sink = "@DEFAULT_AUDIO_SINK@";
const source = "@DEFAULT_AUDIO_SOURCE@";
const clamp = (value, low) => Math.max(low, Math.min(100, Math.round(value)));

class System {
  constructor({
    exec = execFile,
    files = fs,
    now = () => new Date(),
    locale,
  } = {}) {
    Object.assign(this, { exec, files, now, locale });
  }
  call(program, args) {
    return new Promise((resolve, reject) =>
      this.exec(program, args, { timeout: 3000 }, (error, out) =>
        error ? reject(error) : resolve(String(out)),
      ),
    );
  }
  // Returns what to show: a phrase and its values.
  async run({ control, value }) {
    return this[control.replace(/-to$/, "")](value, control.endsWith("-to"));
  }
  // Raise a microphone that another program left almost silent: at 8% a voice
  // is 66 dB down, and nothing can be made out. One that's muted stays muted.
  async hear() {
    const said = await this.call("wpctl", ["get-volume", source]);
    const level = /^Volume: ([\d.]+)\s*$/.exec(said)?.[1];
    if (level === undefined || Number(level) >= 0.3) return false;
    await this.call("wpctl", ["set-volume", source, "0.7"]);
    return true;
  }
  async volume(value, exact) {
    // Turning the sound up while it's muted means someone wants to hear it.
    if (value > 0) await this.call("wpctl", ["set-mute", sink, "0"]);
    const amount = exact
      ? clamp(value, 0) + "%"
      : Math.abs(value) + "%" + (value > 0 ? "+" : "-");
    await this.call("wpctl", ["set-volume", "-l", "1.0", sink, amount]);
    const now = /Volume: ([\d.]+)/.exec(
      await this.call("wpctl", ["get-volume", sink]),
    );
    return ["Sound {percent}%", { percent: Math.round(now?.[1] * 100) || 0 }];
  }
  async mute(on) {
    await this.call("wpctl", ["set-mute", sink, on ? "1" : "0"]);
    return [on ? "Sound off" : "Sound on"];
  }
  bus(name, object, method, ...args) {
    return this.call("gdbus", [
      ...["call", "--session", "--timeout", "2", "--dest", name],
      ...["--object-path", object, "--method", method, ...args],
    ]);
  }
  // The player that is playing, or else the first one.
  async media(method) {
    const root = "/org/mpris/MediaPlayer2";
    const names = [
      ...new Set(
        (
          await this.bus(
            "org.freedesktop.DBus",
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus.ListNames",
          )
        ).match(/org\.mpris\.MediaPlayer2\.[\w.-]+/g),
      ),
    ];
    if (!names.length) return ["Nothing is playing."];
    const playing = await Promise.all(
      names.map((name) =>
        this.bus(
          name,
          root,
          "org.freedesktop.DBus.Properties.Get",
          "org.mpris.MediaPlayer2.Player",
          "PlaybackStatus",
        ).then(
          (out) => out.includes("Playing"),
          () => false,
        ),
      ),
    );
    const player = names[Math.max(0, playing.indexOf(true))];
    await this.bus(player, root, "org.mpris.MediaPlayer2.Player." + method);
    return ["Done"];
  }
  async brightness(value, exact) {
    const root = "/sys/class/backlight";
    let device;
    try {
      device = this.files.readdirSync(root)[0];
    } catch {}
    if (!device || !/^[\w:.-]+$/.test(device))
      return ["This screen’s brightness can’t be changed from here."];
    const read = (name) =>
      Number(this.files.readFileSync(path.join(root, device, name), "utf8"));
    const max = read("max_brightness");
    const now = (read("brightness") / max) * 100;
    // Never dark enough that the way back can't be seen.
    const percent = clamp(exact ? value : now + value, 5);
    await this.call("busctl", [
      ...["call", "org.freedesktop.login1"],
      "/org/freedesktop/login1/session/auto",
      ...["org.freedesktop.login1.Session", "SetBrightness", "ssu"],
      ...["backlight", device, String(Math.round((percent / 100) * max))],
    ]);
    return ["Brightness {percent}%", { percent }];
  }
  async wifi(on) {
    await this.call("nmcli", ["radio", "wifi", on ? "on" : "off"]);
    return ["Done"];
  }
  async bluetooth(on) {
    await this.call("bluetoothctl", ["power", on ? "on" : "off"]);
    return ["Done"];
  }
  async lock() {
    await this.call("loginctl", ["lock-session"]);
    return ["Done"];
  }
  async dark(on) {
    await this.call("gsettings", [
      ...["set", "org.gnome.desktop.interface", "color-scheme"],
      on ? "prefer-dark" : "default",
    ]);
    return ["Done"];
  }
  async quiet(on) {
    await this.call("gsettings", [
      ...["set", "org.gnome.desktop.notifications", "show-banners"],
      String(!on),
    ]);
    return ["Done"];
  }
  time() {
    return [
      this.now().toLocaleTimeString(this.locale?.(), { timeStyle: "short" }),
    ];
  }
  date() {
    return [
      this.now().toLocaleDateString(this.locale?.(), { dateStyle: "full" }),
    ];
  }
  battery() {
    const root = "/sys/class/power_supply";
    let percent;
    try {
      const name = this.files.readdirSync(root).find((id) => /^BAT/.test(id));
      percent = Number(
        this.files.readFileSync(path.join(root, name, "capacity"), "utf8"),
      );
    } catch {}
    return Number.isFinite(percent)
      ? ["Battery {percent}%", { percent }]
      : ["This computer has no battery."];
  }
  // The disk that holds a person's own files, as `df` counts it.
  disk() {
    const { bsize, blocks, bavail } = this.files.statfsSync(os.homedir());
    const size = (count) => Math.round((count * bsize) / 1e9);
    return [
      "{free} GB free of {total} GB",
      { free: size(bavail), total: size(blocks) },
    ];
  }
}
module.exports = { System };
