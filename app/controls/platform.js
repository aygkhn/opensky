// Exactly one operation can access the active snapshot. A timeout invalidates
// subsequent targeting. Never replay input if the outcome is uncertain.
class Access {
  // `keys` is a second line for asking where keys go. Looking at the buttons
  // can take a while, and neither question may cancel the other.
  constructor(adapter, limit, keys, namedLimit) {
    this.namedLimit = namedLimit;
    this.adapter = adapter;
    this.limit = limit;
    this.keys = keys;
    this.focusVersion = 0;
  }
  close(options) {
    this.focusVersion++;
    this.pending?.abort();
    this.adapter?.close?.(options);
    this.keys?.close(options);
  }
  // The window and the control that would get a key now, and where they are.
  // Null when the system can't say. One question at a time, oldest first.
  focus() {
    if (!this.keys) return null;
    // A queued request has no AbortController until it starts. Closing this
    // turn must also invalidate reads still waiting behind another request.
    const version = this.focusVersion;
    return (this.asked = Promise.resolve(this.asked).then(() =>
      version === this.focusVersion ? this.keys.run("focus") : null,
    ));
  }
  // Only a cold Windows reader needs time to start. In that case, return
  // a promise so an input can wait without delaying ordinary picture reads.
  warm(signal) {
    return this.keys?.adapter.warm?.(signal);
  }
  async run(method, target = {}) {
    if (!this.adapter || (this.pending && method !== "snapshot")) return null;
    this.pending?.abort();
    const controller = (this.pending = new AbortController());
    const { signal } = controller;
    const walk = method === "snapshot" && target.named === true && !target.at;
    const timer = setTimeout(
      () => controller.abort(),
      (walk ? this.namedLimit : undefined) ??
        this.limit ??
        (method === "snapshot" ? 310 : 520),
    );
    try {
      const result = await this.adapter[method]({ ...target, signal });
      return signal.aborted ? null : result;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (this.pending === controller) this.pending = null;
    }
  }
}

function platformAccess() {
  if (process.platform !== "linux") return new Access(null);
  const linux = require("./linux");
  return new Access(linux, 900, new Access(linux, 900));
}
module.exports = { Access, platformAccess };
