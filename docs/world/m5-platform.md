# M5 · 平台化

## 1. 目标

让世界地图可以持续演进，而不是每加一个要素都修改核心管线。

平台化不等于彩色主题。视觉方向仍锁定为：

> 羊皮纸 + 墨水，单色线稿。

## 2. 已落地

### 2.1 MapTheme 契约

渲染器不再直接写死颜色、字体和框架开关。

```ts
interface MapTheme {
  id: string;
  background: string;
  ink: string;
  inkRgb: string;
  fontFamily: string;
  paperTexture: boolean;
  vignette: boolean;
  grainSeed: number;
  chrome: {
    title: boolean;
    compass: boolean;
    scale: boolean;
    legend: boolean;
  };
}
```

默认主题：`PARCHMENT_INK`

- 背景 `#f4ecd8`
- 墨水 `#2b241c`
- 纸张颗粒与暗角开启
- 标题、指北针、比例尺、图例开启

`createWorldMapGenerator()` 通过 `new SvgMapDrawingRenderer(PARCHMENT_INK)` 注入主题。后续主题只能改变纸张、墨水、字体、纹理强度和框架开关，不引入彩色地貌。

### 2.2 Golden hash

固定样例与参数生成的 SVG 现在有 SHA-256 门禁：

- 同一输入必须完全可复现
- 视觉结构或默认主题发生非预期变化时测试失败
- 有意修改视觉时必须同步更新 golden hash

### 2.3 世界快照导出

通过开发者控制台 `window.__gamifyMapDev.exportSnapshot()` 可导出 `note-world.snapshot.json`：

```json
{
  "version": 1,
  "savedAt": "2026-12-05T00:00:00.000Z",
  "command": {
    "seed": 123,
    "resolution": 0.16,
    "width": 640,
    "height": 400,
    "semantics": { "version": 1 }
  }
}
```

- 快照保存 `seed + semantics + options`
- 不把 SVG 作为主数据
- 有解析与版本校验
- 通过 `window.__gamifyMapDev.importSnapshot(jsonOrObject)` 可载入快照，用保存的语义重新生成地图，不重新采集笔记
- 后续可基于该格式做分享和只读快照

## 3. 待做

### 3.1 语义扩展点（已落地）

新增 `SemanticProfile` 契约：

```ts
interface SemanticProfile {
  rules: TagRule[];
  terrainOrder: TerrainTextureKind[];
}

interface TagRule {
  pattern: RegExp;
  category: TagCategory;
  site?: SiteKind;
  terrain?: TerrainTextureKind;
}
```

- 标签分类、地标类型、区域地貌在 `projectNoteAtlas()` 阶段一次性解析
- 生成器只消费已经解析好的 `WorldSemantics`
- 自定义规则不影响 Worker，因为 Worker 不再重新解释标签
- 默认配置为 `DEFAULT_SEMANTIC_PROFILE`
- 新增一种标签可以通过扩展规则映射到现有视觉词汇，不需要改核心管线
- 聚落命名器仍需通过端口替换，属于后续增强

### 3.2 快照

- 快照导出已落地（`note-world.snapshot.json`）
- 快照导入已接入
- 历史地图对比

### 3.3 质量门禁

- golden hash 视觉回归（已落地）
- 性能预算进入 CI（已有一部分）
- 更大规模数据基准

## 4. 完成标准

- 新增一种符号/地貌不需要改核心管线。
- 主题只通过契约注入，渲染器不写死视觉常量。
- 快照可重建，且不依赖完整笔记正文。
- 单色视觉方向保持一致。
