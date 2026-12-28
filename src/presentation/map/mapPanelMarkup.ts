/** Static controls and content slots for the note map panel. */
export const MAP_PANEL_MARKUP = `
<section class="map-panel" id="map-panel" aria-labelledby="map-heading" hidden>
  <div class="map-head">
    <button type="button" class="map-control" data-close>返回</button>
    <h3 id="map-heading">旅人地图册</h3>
    <button type="button" class="map-control" data-fullscreen aria-label="全屏查看地图">全屏</button>
    <details class="map-actions">
      <summary class="map-control">更多</summary>
      <div class="map-action-list">
        <button type="button" class="map-control" data-export-image aria-label="导出大图 SVG">导出图片</button>
        <button type="button" class="map-control" data-compare-world aria-haspopup="dialog">版本对照</button>
      </div>
    </details>
  </div>
  <div class="map-exploration-controls">
    <nav class="map-region-navigation" aria-label="地图范围" hidden><button type="button" class="map-control" hidden>返回大陆总览</button><select class="map-control" aria-label="探索区域"></select></nav>
    <button type="button" class="map-control" data-reading-route aria-expanded="false" aria-controls="map-reading-route-start map-reading-route-result" hidden>阅读路线</button>
  </div>
  <select class="map-control map-reading-route-start" id="map-reading-route-start" aria-label="路线起点" hidden></select>
  <aside class="map-first-guide" hidden><span></span><button type="button" class="map-control" aria-label="关闭使用提示">知道了</button></aside>
  <div class="map-exploration-body">
  <div class="map-stage" role="group" tabindex="0" aria-label="由思源笔记生成的奇幻地图"><div class="map-viewport"></div><div class="map-zoom" role="group" aria-label="地图缩放"><button type="button" data-zoom-out aria-label="缩小地图">−</button><button type="button" data-zoom-in aria-label="放大地图">＋</button></div></div>
  <section class="map-directory-panel" aria-label="区域目录" hidden></section>
  </div>
  <section class="map-reading-route-result" id="map-reading-route-result" aria-label="阅读路线" hidden>
    <p class="map-reading-route-status" role="status"></p><ol aria-label="沿途站点"></ol>
  </section>
  <details class="map-regional-notes" hidden><summary>区域笔记</summary><ul></ul></details>
  <div class="map-reference-actions">
    <details class="map-legend" hidden><summary class="map-control">图例</summary><div class="map-legend-content"></div></details>
    <button type="button" class="map-control" data-open-atlas aria-haspopup="dialog" hidden>翻阅地图册</button>
  </div>
  <div class="map-tooltip" role="tooltip" hidden></div><div class="map-filters" hidden></div><details class="map-chronicle" hidden><summary><span class="map-chronicle-kicker">世界志</span><span class="map-chronicle-summary"></span></summary><div class="map-chronicle-body"></div></details><p class="map-status" role="status"></p></section>
`;
