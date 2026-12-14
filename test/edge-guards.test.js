const test = require("node:test");
const assert = require("node:assert");
const Utils = require("../js/utils.js");
const Collage = require("../js/collage.js");

test("savedPercent 拒绝 NaN / Infinity / 负数压缩体积", () => {
  assert.strictEqual(Utils.savedPercent(1000, NaN), 0);
  assert.strictEqual(Utils.savedPercent(Infinity, 500), 0);
  assert.strictEqual(Utils.savedPercent(1000, Infinity), 0);
  assert.strictEqual(Utils.savedPercent(1000, -100), 0);
});

test("computeGrid 对 Infinity / NaN 回退到 1x1", () => {
  assert.deepStrictEqual(Collage.computeGrid(Infinity), { cols: 1, rows: 1 });
  assert.deepStrictEqual(Collage.computeGrid(NaN), { cols: 1, rows: 1 });
});

test("coverDraw 与 containFit 对零或非法尺寸安全返回 0 矩形", () => {
  assert.deepStrictEqual(Collage.coverDraw(0, 100, 800, 800), { sx: 0, sy: 0, sw: 0, sh: 0 });
  assert.deepStrictEqual(Collage.coverDraw(100, 100, -1, 800), { sx: 0, sy: 0, sw: 0, sh: 0 });
  assert.deepStrictEqual(Collage.containFit(100, NaN, 800, 800), { dx: 0, dy: 0, dw: 0, dh: 0 });
  assert.deepStrictEqual(Collage.containFit(100, 100, 0, 800), { dx: 0, dy: 0, dw: 0, dh: 0 });
});

test("computeCanvasSize 对负数或非有限 cell/gap 不产生负宽高或 NaN", () => {
  assert.deepStrictEqual(Collage.computeCanvasSize(4, -100, -8), { cols: 2, rows: 2, width: 0, height: 0 });
  assert.deepStrictEqual(Collage.computeCanvasSize(4, NaN, Infinity), { cols: 2, rows: 2, width: 0, height: 0 });
});
