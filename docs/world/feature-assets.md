# 地图地貌与地标素材

## 1. 当前表达

地图仍然是羊皮纸 + 墨水单色，但山川和河流已经不再只是单条折线：

- 较长河段的双岸线从上游向下游逐渐拉开，短支流使用细线。沿有水域标签倾向的岸段，短水纹画在水侧；
- 山脊几何引导主峰、次峰和矮丘的疏密与位置，近处峰体遮住后方笔触，排线落在峰体右侧；
- 山地区域的细丘脊纹理为道路、河道、地名、聚落和地标留出空隙；
- 林地由松树与阔叶树组成，森林标签的强度影响林地密度，树冠与道路和地名之间保留空隙；
- 农田标签提供田块的语义来源。田块落在本区域的低缓地面，田垄方向参考坡向，留出的空隙使田块与林地、河道和聚落容易区分；
- 松树取自 Kenney Cartography Pack（CC0），山峰、矮丘和阔叶树使用原创线稿。素材以内联路径随 SVG 导出；
- 港口、书库、市场、塔楼等地标使用原创单色图章，和图例共用同一套符号。
  图章由已有的地标类型选择，位置及点击跳转沿用原有地标数据。
- 城镇用两栋坡顶建筑表示，城市用更宽的建筑群和中央塔楼表示。图例使用相同图章，
  道路和边界样本沿用图面的描边与虚线样式。

核心入口：

- `src/features/world/adapters/rendering/MapSymbols.ts`
- `src/features/world/adapters/rendering/MapFeatureRenderer.ts`
- `src/features/world/adapters/rendering/MapForestRenderer.ts`
- `src/features/world/adapters/rendering/MapFieldAndShoreRenderer.ts`
- `src/features/world/adapters/rendering/MapSettlementSymbol.ts`
- `src/features/world/adapters/rendering/SvgMapDrawingRenderer.ts`

## 2. 数据边界

```text
Landform / River geometry
  → MapDrawing.feature / MapDrawing.texture
  → MapFeatureRenderer
  → MapSymbolLibrary
  → SVG
```

- `MapDrawing.feature` 是抽象绘制契约：山脊/河流、路径、重要度、区域和标签。
- `MapDrawing.texture` 提供山地和森林纹理点、田块方向，以及从陆水交界提取的岸纹路径。
- `MapFeatureRenderer` 只负责排布，不知道思源或笔记正文。
- `MapSymbolLibrary` 只负责图形素材，不参与地形和语义判断。
- `MapDrawing.site` 提供地标类型、位置和对应页面，SVG 渲染器据此选择图章。
- 渲染器只消费 `MapDrawing`，不读取 `NoteAtlas`。

## 3. 素材格式

一个符号包是 `MapSymbolAsset[]`：

```ts
interface MapSymbolAsset {
  id: string;
  viewBox: string;
  /** 内联 SVG 内容；不要写死颜色，继承 <use> 外层的 stroke/fill。 */
  body: string;
}
```

内置符号：

- `peak`、`peak-crag`、`foothill`：带坡面排线的山峰与矮丘路径；
- `tree`：Kenney 松树矢量路径（viewBox `662 142 25 48`）；
- `tree-canopy`：阔叶树矢量路径；
- `ripple`：程序化水纹，保持轻量并贴合河道方向；
- `landmark-*`：十种地标图章，在 `MapLandmarkSymbols.ts` 中定义。自定义素材包缺少对应图章时，仍可用几何符号显示地标。

Kenney 原始素材是一张 832×448 的矢量雪碧图。我们按图标所在的 64×64 网格
提取路径，并把 `viewBox` 收紧到图标实际边界；原始网格的留白很大，直接使用
会让符号在画布上显得过小。路径不写 `stroke`，因此会继承外层的主题墨水色；
`stroke-width` 使用 viewBox 单位，随 `<use>` 的宽高一起缩放。

`parseMapSymbolPack()` 会校验：

- ID 唯一且只含小写字母、数字和 `-`；
- `viewBox` 格式正确；
- 不包含 `<script>`、`<foreignObject>`、事件属性或 `javascript:`；
- 不引用外部 `href`；
- `<image>` 只允许自包含的 PNG data URI，且必须带 `width` 和 `height`。
  `http(s)`、`file:`、SVG data URI 等一律拒绝。

`<image>` 支持是为后续自定义素材包准备的能力，内置符号包只使用矢量路径。

## 4. 替换为自定义素材

当前版本通过代码注入符号包，不读取工作空间文件：

```ts
const symbols = new MapSymbolLibrary([
  {
    id: 'peak',
    viewBox: '0 0 32 18',
    body: '<path d="M1 17L8 7L13 12L18 2L31 17Z"/>',
  },
  {
    id: 'ripple',
    viewBox: '0 0 20 8',
    body: '<path d="M1 5Q4 2 7 5T13 5T19 5"/>',
  },
]);

const renderer = new SvgMapDrawingRenderer(PARCHMENT_INK, symbols);
```

需要内嵌位图时，只能使用 PNG data URI：

```ts
{
  id: 'tree',
  viewBox: '0 0 128 128',
  body: '<image href="data:image/png;base64,..." width="128" height="128"/>',
}
```

也可以在浏览器装配根传入：

```ts
createWorldMapGenerator({ symbols });
```

未来若要读取素材清单，可把工作空间 JSON 通过 `parseMapSymbolPack()` 校验后
构造成 `MapSymbolLibrary`。当前没有面向普通用户的素材上传 UI，也没有从
工作空间自动加载素材。

## 5. 制作素材的建议

- 优先使用矢量路径；位图只在无法矢量化时使用，并内嵌为 data URI；
- 图形内部不要写死颜色，让 `<use>` 继承主题的 ink；
- 保持透明背景，并把 `viewBox` 收紧到实际内容；
- 山峰符号底部对齐山脊点，水纹围绕中心旋转；
- 单色线稿应留白，不要用大面积黑色填充；
- 素材必须自有或授权明确，并更新 `THIRD-PARTY-NOTICES.md`。

Kenney Cartography Pack 的授权是 CC0，允许修改和商用。本项目提取了松树路径，
并收紧了 viewBox。来源：
https://kenney.nl/assets/cartography-pack

## 6. 缓存与版本

素材或排布规则改变会改变 SVG 输出，因此必须让旧缓存失效：

- 当前地图缓存 key 版本为 `map-v20`；
- 后续添加素材包时，应把 `symbolPackId` 一并写入缓存 key；
- 不要只依赖缓存 TTL。

## 7. 验证

- `tests/world-visual.test.ts` 检查符号定义、山脊、水纹、森林纹理、符号包
  安全策略和确定性；
- `npm run verify:semantic` 生成语义优先预览截图；
- `npm run verify:map` 验证正式面板路径；
- 视觉基准哈希在 `tests/world-visual.test.ts`，素材变化后需要同步更新。
