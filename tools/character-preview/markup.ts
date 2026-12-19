/** Static shell for the read-only character sheet preview. */
export const previewMarkup = `
  <header class="preview-header">
    <div>
      <p class="eyebrow">Gamify for SiYuan · 开发预览</p>
      <h1>角色设定预览</h1>
      <p class="hint">读取源码里的代码像素角色，改完后刷新页面即可看到最新矩阵。调色板改动只用于试看和复制，不会自动写回源码。</p>
    </div>
    <div class="header-controls">
      <label>角色<select id="character-select"></select></label>
      <label class="check"><input id="toggle-breath" type="checkbox" checked />呼吸</label>
      <label class="check"><input id="toggle-blink" type="checkbox" checked />眨眼</label>
    </div>
  </header>
  <main class="preview-workspace">
    <section class="panel stage-panel">
      <div class="panel-head"><h2>主预览</h2><span id="stage-caption"></span></div>
      <div id="stage" class="stage"></div>
      <div class="stage-controls">
        <label>姿势<select id="pose-select"></select></label>
        <label>缩放<select id="zoom-select"><option value="2">2×</option><option value="3">3×</option><option value="4" selected>4×</option><option value="5">5×</option><option value="6">6×</option></select></label>
        <div id="expression-buttons" class="chip-row" role="group" aria-label="表情"></div>
      </div>
    </section>
    <section class="panel compare-panel">
      <div class="panel-head"><h2>参考对照</h2><span>本地参考图</span></div>
      <div class="compare-grid">
        <figure class="compare-card">
          <div id="compare-current" class="compare-art"></div>
          <figcaption>当前立绘</figcaption>
        </figure>
        <figure class="compare-card">
          <div class="compare-reference-wrap"><img id="compare-reference" alt="参考图" hidden /></div>
          <figcaption><select id="reference-select" aria-label="选择参考图"></select></figcaption>
        </figure>
      </div>
      <p id="compare-empty" class="hint">把参考图放到 .local/art-references/ 后刷新，可在这里并排对照。</p>
    </section>
    <section class="panel">
      <h2>全部姿势与表情</h2>
      <div id="gallery" class="gallery"></div>
      <h2>地图与阅读头像</h2>
      <div id="avatar-stage" class="avatar-stage"></div>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>调色板试看</h2><button id="reset-palette" type="button">还原源码配色</button></div>
      <div id="palette" class="palette-grid"></div>
      <label class="palette-copy">当前调色板 JSON<textarea id="palette-json" readonly rows="8"></textarea></label>
      <div class="palette-actions"><button id="copy-palette" type="button">复制当前调色板</button><span id="copy-status" role="status"></span></div>
    </section>
    <section class="panel">
      <h2>部件分层</h2>
      <div id="layers" class="layer-list"></div>
      <p id="art-stats" class="art-stats"></p>
      <h2>实际显示大小</h2>
      <div id="actual-size" class="actual-size"></div>
    </section>
    <section class="panel galgame-panel">
      <div class="panel-head"><h2>Galgame 咖啡屋模拟</h2><span>仅预览页模拟，不改变生产默认</span></div>
      <div id="galgame-stage" class="galgame-stage">
        <img class="galgame-bg" src="/assets/story-cafe.png" alt="" />
        <div id="galgame-portrait" class="galgame-portrait"></div>
      </div>
      <div class="galgame-dialogue"><strong id="galgame-name">少女</strong><p>这边还有个空位。</p></div>
    </section>
  </main>`;
