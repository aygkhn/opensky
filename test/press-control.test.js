const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { namedControl, pressControl } = require("../app/press-control");
const { named } = require("../app/controls/cost");

test("a request to click names its control, with and without the ending", () => {
  assert.deepEqual(namedControl("Ara düğmesine tıkla"), ["ara"]);
  assert.deepEqual(namedControl("Haberlere tıklar mısın?"), [
    "haberler",
    "haberlere",
  ]);
  assert.deepEqual(namedControl("Giriş yap butonuna bas"), ["giriş yap"]);
  assert.deepEqual(namedControl("Click the Search button"), ["Search"]);
  for (const text of [
    "tıkla",
    "İkinci bağlantıya tıkla",
    "buna tıkla",
    "şuraya tıkla",
    "click this",
    "Bu sayfayı özetle",
  ])
    assert.equal(namedControl(text), null, text);
});

function helper(item, code = 0) {
  const written = [];
  const run = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdin = Object.assign(new EventEmitter(), {
      write(text) {
        written.push(text);
        setImmediate(() => {
          if (item) child.stdout.emit("data", JSON.stringify(item) + "\n");
          else child.emit("close", 3);
        });
      },
      end(text) {
        written.push(text);
        setImmediate(() => child.emit("close", text === "press\n" ? code : 4));
      },
    });
    return child;
  };
  return { run, written };
}

test("a found control is pressed only when a mistake would cost nothing", async () => {
  const safe = helper({ name: "Haberler", role: "link" });
  assert.equal(await pressControl(["haberler"], safe), "Haberler");
  assert.deepEqual(safe.written, ['{"names":["haberler"]}\n', "press\n"]);
  for (const name of ["Gönder", "Satın al", "Hesabı sil", "Send", "Delete"]) {
    const risky = helper({ name, role: "push button" });
    assert.equal(await pressControl([name], risky), undefined);
    assert.equal(risky.written.at(-1), "no\n", name);
  }
  assert.equal(await pressControl(["yok"], helper(null)), undefined);
  const stopped = helper({ name: "Haberler" });
  const signal = AbortSignal.abort();
  assert.equal(await pressControl(["x"], { ...stopped, signal }), undefined);
  assert.equal(stopped.written.at(-1), "no\n");
});

test("Turkish button names that cost something need approval", () => {
  for (const [name, kind] of Object.entries({
    "Satın Al": "pay",
    "SATIN AL": "pay",
    "Siparişi onayla": "pay",
    Öde: "pay",
    Sil: "delete",
    "Hesabı sil": "delete",
    Kaldır: "delete",
    Gönder: "send",
    GÖNDER: "send",
    Paylaş: "send",
    "Kabul ediyorum": "agree",
    "İzin ver": "agree",
  }))
    assert.equal(named(name), kind, name);
  for (const name of [
    "Ara",
    "Haberler",
    "Ayarlar",
    "Ödev",
    "Silikon",
    "Giriş yap",
    "Kapat",
    "Kurs",
    "İletişim",
    "Yüklenenler",
    "İndirilenler",
  ])
    assert.equal(named(name), null, name);
});
