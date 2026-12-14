/*
 * imgslim 拼图模块：把 N 张图均匀排布进一张网格大图。
 * 纯几何计算，浏览器（window.ImgSlimCollage）与 Node 测试环境通用。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ImgSlimCollage = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function isPositiveFinite(v) {
    return typeof v === "number" && Number.isFinite(v) && v > 0;
  }

  /**
   * 计算 N 张图的网格布局。
   * 1-3 张排成一行；更多张取接近正方形的网格（列数 = ceil(sqrt(n))）。
   */
  function computeGrid(count) {
    var raw = Number(count);
    var n = Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : 1;
    if (n <= 3) {
      return { cols: n, rows: 1 };
    }
    var cols = Math.ceil(Math.sqrt(n));
    return { cols: cols, rows: Math.ceil(n / cols) };
  }

  /**
   * “填满裁剪”模式：返回在原图上截取的矩形，使内容无变形地铺满格子。
   * 结果可直接作为 drawImage 的源矩形参数（居中裁剪）。
   */
  function coverDraw(imgW, imgH, cellW, cellH) {
    if (!isPositiveFinite(imgW) || !isPositiveFinite(imgH) || !isPositiveFinite(cellW) || !isPositiveFinite(cellH)) {
      return { sx: 0, sy: 0, sw: 0, sh: 0 };
    }
    var scale = Math.max(cellW / imgW, cellH / imgH);
    var sw = cellW / scale;
    var sh = cellH / scale;
    return {
      sx: (imgW - sw) / 2,
      sy: (imgH - sh) / 2,
      sw: sw,
      sh: sh,
    };
  }

  /**
   * “完整显示”模式：等比缩小整张图放进格子并居中。
   * 返回目标矩形（drawImage 的 dx/dy/dw/dh，相对格子左上角）。
   */
  function containFit(imgW, imgH, cellW, cellH) {
    if (!isPositiveFinite(imgW) || !isPositiveFinite(imgH) || !isPositiveFinite(cellW) || !isPositiveFinite(cellH)) {
      return { dx: 0, dy: 0, dw: 0, dh: 0 };
    }
    var scale = Math.min(cellW / imgW, cellH / imgH);
    var dw = imgW * scale;
    var dh = imgH * scale;
    return {
      dx: (cellW - dw) / 2,
      dy: (cellH - dh) / 2,
      dw: dw,
      dh: dh,
    };
  }

  /**
   * 画布总尺寸：格子网格 + 格子间间距（无外边距）。
   */
  function computeCanvasSize(count, cell, gap) {
    var grid = computeGrid(count);
    var safeCell = Number.isFinite(Number(cell)) ? Math.max(0, Number(cell)) : 0;
    var safeGap = Number.isFinite(Number(gap)) ? Math.max(0, Number(gap)) : 0;
    return {
      cols: grid.cols,
      rows: grid.rows,
      width: grid.cols * safeCell + (grid.cols - 1) * safeGap,
      height: grid.rows * safeCell + (grid.rows - 1) * safeGap,
    };
  }

  return {
    computeGrid: computeGrid,
    coverDraw: coverDraw,
    containFit: containFit,
    computeCanvasSize: computeCanvasSize,
  };
});
