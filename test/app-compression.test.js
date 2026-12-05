const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Utils = require("../js/utils.js");

// Exercise the actual app event handlers, with controllable Canvas completion
// and debounce timers so asynchronous request ordering is deterministic.
function app() {
  const elements = new Map();
  const encodes = [];
  const urls = [];
  const revoked = [];
  const timers = new Map();
  const requests = [];
  const zipEntries = [];
  let nextTimer = 0;
  function element() {
    const handlers = {};
    const classes = new Set();
    return {
      children: [], value: "", files: [], disabled: false,
      classList: {
        add: name => classes.add(name), remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name) { if (classes.has(name)) classes.delete(name); else classes.add(name); },
      },
      addEventListener(name, handler) { handlers[name] = handler; },
      fire(name) { return handlers[name]({ target: this }); },
      appendChild(child) { this.children.push(child); },
      set innerHTML(value) { this.children = []; },
      querySelector() { return element(); },
      querySelectorAll() { return []; },
      showModal() { this.open = true; },
      getContext() { return { drawImage() {}, fillRect() {} }; },
      click() {}, remove() {},
    };
  }
  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  get("quality").value = "0.8";
  get("format").value = "auto";
  get("max-dim").value = "4096";
  class Image {
    constructor() { this.naturalWidth = 100; this.naturalHeight = 100; }
    set src(value) { queueMicrotask(() => this.onload()); }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8"), {
    window: {
      ImgSlimUtils: Utils,
      ImgSlimCollage: require("../js/collage.js"),
      ImgSlimZip: { buildZip(entries) { zipEntries.push(entries); return new Uint8Array(); } },
      ImgSlimI18n: { t: key => key, applyStatic() {}, toggleLabel: () => "EN" },
    },
    document: {
      body: element(),
      getElementById: get, querySelector: get, addEventListener() {},
      createElement(tag) {
        if (tag !== "canvas") return element();
        return {
          getContext: () => ({ drawImage() {} }),
          toBlob(callback, mime, quality) { encodes.push({ callback, mime, quality }); },
        };
      },
    },
    Image, Blob, navigator: {},
    URL: {
      createObjectURL(blob) { const url = "blob:" + urls.length; urls.push({ url, blob }); return url; },
      revokeObjectURL: url => revoked.push(url),
    },
    fetch(url) {
      if (url.endsWith("/health")) return Promise.reject(new Error("Offline test backend"));
      return new Promise((resolve, reject) => requests.push({ resolve, reject }));
    },
    AbortSignal: { timeout() {} },
    setTimeout(callback, delay) { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return {
    get, encodes, urls, revoked, requests, zipEntries, settle,
    async add(count = 1) {
      get("file-input").files = Array.from({ length: count }, (_, i) => ({ name: `image-${i}.png`, type: "image/png", size: 100 }));
      get("file-input").fire("change");
      await settle();
    },
    changeQuality(value) { get("quality").value = String(value); get("quality").fire("input"); },
    async debounce() {
      for (const [id, timer] of timers) {
        if (timer.delay === 400) { timers.delete(id); timer.callback(); }
      }
      await settle();
    },
    async complete(index, blob) { encodes[index].callback(blob); await settle(); },
  };
}

test("older compression cannot overwrite a newer result", async () => {
  const ui = app();
  await ui.add();
  ui.changeQuality(0.4);
  await ui.debounce();
  assert.deepEqual(ui.encodes.map(job => job.quality), [0.8, 0.4]);
  const latest = { type: "image/png", size: 40 };
  await ui.complete(1, latest);
  const latestUrl = ui.urls.find(entry => entry.blob === latest).url;
  const obsolete = { type: "image/png", size: 80 };
  await ui.complete(0, obsolete);
  assert.equal(ui.urls.some(entry => entry.blob === obsolete), false);
  assert.equal(ui.revoked.includes(latestUrl), false);
  const thumbnail = ui.get("results").children[0].children[0].children[0];
  assert.equal(thumbnail.src, latestUrl);
});

test("obsolete failures cannot replace successful results with errors", async () => {
  const ui = app();
  await ui.add();
  ui.changeQuality(0.4);
  await ui.debounce();
  await ui.complete(1, { type: "image/png", size: 40 });
  await ui.complete(0, null);
  assert.equal(ui.get("results").children[0].className, "card status-done");
  assert.equal(ui.get("download-all").disabled, false);
});

test("clear discards active results and skips queued images", async () => {
  const ui = app();
  await ui.add(2);
  ui.get("clear-all").fire("click");
  const obsolete = { type: "image/png", size: 80 };
  await ui.complete(0, obsolete);
  assert.equal(ui.urls.some(entry => entry.blob === obsolete), false);
  assert.equal(ui.encodes.length, 1);
  assert.equal(ui.get("results").children.length, 0);
  assert.equal(ui.get("download-all").disabled, true);
});

test("settings changes invalidate old work during the debounce delay", async () => {
  const ui = app();
  await ui.add(2);
  ui.changeQuality(0.4);
  const obsolete = { type: "image/png", size: 80 };
  await ui.complete(0, obsolete);
  assert.equal(ui.urls.some(entry => entry.blob === obsolete), false);
  assert.equal(ui.encodes.length, 1);
  await ui.debounce();
  assert.equal(ui.encodes.length, 2);
  assert.equal(ui.encodes[1].quality, 0.4);
});

test("current batch still processes all images and replaces old URLs", async () => {
  const ui = app();
  await ui.add(2);
  const first = { type: "image/png", size: 80 };
  await ui.complete(0, first);
  await ui.complete(1, { type: "image/png", size: 70 });
  assert.equal(ui.get("results").children.length, 2);
  assert.ok(ui.get("results").children.every(card => card.className === "card status-done"));
  ui.changeQuality(0.4);
  await ui.debounce();
  await ui.complete(2, { type: "image/png", size: 40 });
  assert.ok(ui.revoked.includes(ui.urls.find(entry => entry.blob === first).url));
  await ui.complete(3, { type: "image/png", size: 35 });
  assert.ok(ui.get("results").children.every(card => card.className === "card status-done"));
});

test("current failures remain visible and can recover after a settings change", async () => {
  const ui = app();
  await ui.add();
  await ui.complete(0, null);
  assert.equal(ui.get("results").children[0].className, "card status-error");
  assert.equal(ui.get("download-all").disabled, true);
  ui.changeQuality(0.4);
  await ui.debounce();
  await ui.complete(1, { type: "image/png", size: 40 });
  assert.equal(ui.get("results").children[0].className, "card status-done");
  assert.equal(ui.get("download-all").disabled, false);
});

test("cleared backend requests do not start Canvas fallback or show failure toasts", async () => {
  const ui = app();
  await ui.settle();
  ui.get("backend-toggle").classList.add("active");
  await ui.add();
  assert.equal(ui.requests.length, 1);
  ui.get("clear-all").fire("click");
  ui.requests[0].reject(new Error("Backend disconnected"));
  await ui.settle();
  assert.equal(ui.encodes.length, 0);
  assert.equal(ui.get("toast").classList.contains("show"), false);
  assert.equal(ui.get("results").children.length, 0);
});

test("active backend failures still fall back to Canvas compression", async () => {
  const ui = app();
  await ui.settle();
  ui.get("backend-toggle").classList.add("active");
  await ui.add();
  ui.requests[0].reject(new Error("Backend disconnected"));
  await ui.settle();
  assert.equal(ui.encodes.length, 1);
  await ui.complete(0, { type: "image/png", size: 40 });
  assert.equal(ui.get("results").children[0].className, "card status-done");
});

test("recompression releases decode URLs while keeping the current downloadable output", async () => {
  const ui = app();
  await ui.add();
  await ui.complete(0, { type: "image/png", size: 70 });
  ui.changeQuality(0.4);
  await ui.debounce();
  const latest = { type: "image/png", size: 40 };
  await ui.complete(1, latest);
  const live = ui.urls.filter(entry => !ui.revoked.includes(entry.url));
  assert.equal(live.length, 1);
  assert.equal(live[0].blob, latest);
  ui.get("clear-all").fire("click");
  assert.equal(ui.urls.filter(entry => !ui.revoked.includes(entry.url)).length, 0);
});

test("encoding failure does not retain its successful decode URL", async () => {
  const ui = app();
  await ui.add();
  await ui.complete(0, null);
  assert.equal(ui.get("results").children[0].className, "card status-error");
  assert.equal(ui.urls.filter(entry => !ui.revoked.includes(entry.url)).length, 0);
});

test("repeated collage rendering releases temporary URLs without revoking output previews", async () => {
  const ui = app();
  await ui.add();
  const output = { type: "image/png", size: 40 };
  await ui.complete(0, output);
  const preview = ui.urls.find(entry => entry.blob === output).url;
  for (let i = 0; i < 3; i++) {
    ui.get("collage-btn").fire("click");
    await ui.settle();
  }
  assert.deepEqual(ui.urls.filter(entry => !ui.revoked.includes(entry.url)).map(entry => entry.url), [preview]);
});

test("ZIP names and data describe the same snapshot even if compression finishes during export", async () => {
  const ui = app();
  await ui.add();
  let finishRead;
  const oldBlob = { type: "image/png", size: 40, arrayBuffer: () => new Promise(resolve => { finishRead = resolve; }) };
  await ui.complete(0, oldBlob);
  ui.get("download-all").fire("click");
  ui.changeQuality(0.4);
  await ui.debounce();
  await ui.complete(1, { type: "image/jpeg", size: 20 });
  finishRead(Uint8Array.from([137, 80, 78, 71]).buffer);
  await ui.settle();
  assert.equal(ui.zipEntries.length, 1);
  assert.equal(ui.zipEntries[0][0].name, "image-0-imgslim.png");
  assert.deepEqual(Array.from(ui.zipEntries[0][0].data), [137, 80, 78, 71]);
});

test("ZIP duplicate names are assigned in selection order, independent of read completion order", async () => {
  const ui = app();
  const files = [0, 1].map(() => ({ name: "photo.png", type: "image/png", size: 100 }));
  ui.get("file-input").files = files;
  ui.get("file-input").fire("change");
  await ui.settle();
  const finish = [];
  for (let index = 0; index < 2; index++) {
    await ui.complete(index, { type: "image/png", size: 40, arrayBuffer: () => new Promise(resolve => { finish[index] = resolve; }) });
  }
  ui.get("download-all").fire("click");
  finish[1](Uint8Array.from([2]).buffer);
  await ui.settle();
  finish[0](Uint8Array.from([1]).buffer);
  await ui.settle();
  const entries = ui.zipEntries[0];
  assert.deepEqual(Array.from(entries, entry => entry.name), ["photo-imgslim.png", "photo-imgslim-2.png"]);
  assert.deepEqual(Array.from(entries, entry => entry.data[0]), [1, 2]);
});
