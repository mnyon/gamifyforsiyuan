# 代码像素角色

剧情角色的立绘、表情和头像由源码中的像素矩阵绘制，不再要求每个姿势都准备一张 PNG。首个落地的角色是咖啡屋的窗边常客（少女）：她的房间立绘、台词立绘、六种表情、地图头像和阅读邀约头像都已走代码渲染，并已通过视觉验收升级为高精度 v2（192×208、56 色）。咖啡屋背景也已换成代码矩阵底图 `cafe-night`（480×270、56 色）叠加纯代码微动效。道具和商店素材可以使用位图。

Habitica 角色面板里的官方远程图层属于玩家账户外观，不在此范围内。

## 设计边界

- **低分辨率像素风**：少女 v2 房间立绘画布为 192×208（旧 v1 为 88×108），地图与阅读头像为独立的 32×32 小画布；整数像素、硬边缩放，靠细节密度而不是提高分辨率。
- **字符矩阵即源文件**：每个部件是一段可读文本，`.` 透明，其余字符是语义色位。矩阵直接写在 TypeScript 数据文件里，不引入二进制或压缩格式。
- **语义色位与角色调色板**：字符只表示材质角色（如 `h` 头发底色、`c` 主衣料、`a` 点缀绿、`#` 描边），具体色值由角色自己的调色板提供。换配色只改调色板，同一部件可在不同角色身上换色。
- **纸娃娃分层**：姿势决定使用哪些部件变体及摆放偏移；表情只覆盖眼、眉、嘴等槽位，其余部件与位置不变。通用部件被多个角色复用后再提升进共享库。
- **动效只作点睛**：正式立绘使用呼吸、眨眼和表情替换，试览另有发丝和手部道具的局部帧；不做全身骨骼动作。`prefers-reduced-motion: reduce` 时关闭动画。

## 源码位置

| 文件 | 职责 |
| --- | --- |
| `src/features/story/domain/PixelCharacter.ts` | 语义色位表、部件/姿势/表情/头像类型，以及矩阵、色位、槽位与画布范围校验 |
| `src/features/story/domain/PixelArtwork.ts` | 把部件与姿势编译成带颜色的像素横向游程（纯函数，可在 Node 测试） |
| `src/features/story/domain/PixelBackground.ts` | 整幅背景矩阵模型、校验，以及按颜色聚合游程为 SVG 路径的编译 |
| `src/features/story/application/PixelCharacters.ts` | 代码角色注册表，按角色、姿势、表情编译立绘或头像 |
| `src/features/story/application/PixelBackgrounds.ts` | 代码背景注册表，按编号编译整幅背景 |
| `src/features/story/application/backgrounds/cafeNight.ts` | 雨夜咖啡屋背景矩阵（转换器生成，480×270、56 色） |
| `src/features/story/application/characters/cafeRegularV2.ts` | 生产角色注册、56 色调色板、姿势与表情配置 |
| [cafeRegularV2 部件目录](../../src/features/story/application/characters/cafeRegularV2/) | 192×208 立绘、六个表情、眨眼与 32×32 头像 |
| `src/features/story/application/characters/cafeRegular.ts` | 旧 v1 窗边常客装配，仅保留在预览页作对照，不再进入默认故事 |
| `src/features/story/application/characters/cafeRegularPalette.ts` | 少女的调色板：粉色主色、绿色点缀 |
| `src/features/story/application/characters/cafeRegularPortrait*.ts` | 坐姿立绘的部件矩阵分组（椅子、头发、服装、手臂、书等） |
| `src/features/story/application/characters/cafeRegularFace.ts` | 各表情的眼、眉、嘴及闭眼部件 |
| `src/features/story/application/characters/cafeRegularAvatar.ts` | 32×32 头像各图层 |
| `src/features/story/presentation/PixelCharacterArt.ts` | 把编译结果拼成内联 SVG：每个部件一个 `<g>`，每个像素游程一个 `<rect>` |
| `src/features/story/presentation/PixelBackgroundArt.ts` | 把背景编译结果拼成内联 SVG：每种颜色一条 `<path>`，整幅场景只有几十个节点 |
| `src/features/story/presentation/CafeAmbience.ts` | 背景上的纯代码微动效：窗内雨丝与玻璃水痕、路灯/吊灯/烛光呼吸、杯口蒸汽 |
| `src/features/story/presentation/StoryArt.ts` | `storyVisual()` 渲染代码立绘与头像；`updateStoryVisual()` 原地替换表情 |
| `src/features/story/presentation/story.css` | SVG 尺寸与呼吸、眨眼关键帧 |

少女 v2 的半身像按混合分层装配：基础 `portrait` 层在五官区域留空，各表情只覆盖该矩形内的 `face-<表情>` 部件；`quiet`、`looking`、`looking-room` 等带闭眼眨眼图层，`smiling` 的笑眼本身就是闭眼弧线，不再叠加眨眼。旧 v1 坐姿的部位顺序（椅子 → 后发 → 腿与鞋 → 裙子 → 上衣 → 绿书 → 手臂 → 头 → 前发 → 眉 → 眼 → 嘴 → 绿发结）仍可在预览页选择「少女 v1 旧版」查看。

## 故事内容里的引用

故事配置用代码对象指定角色立绘、地图头像和咖啡屋背景。

```json
{
  "character": "cafe-regular",
  "pose": "bust",
  "expression": "quiet",
  "x": 43,
  "y": 24,
  "width": 25
}
```

- 立绘图层、台词 `sprite`、重逢 `sprite` 接受代码立绘对象（`character` + `pose` + `expression`），可带图层摆放字段。
- `mapAvatar`、地图气泡 `avatar` 和阅读头像接受代码头像对象：`{ "character": "cafe-regular", "view": "avatar" }`。
- `cafe.background` 接受代码背景对象：`{ "background": "cafe-night" }`。
- `defaultStory.json` 中窗边常客的以上字段已全部改为代码引用（姿势为 `bust`）。
- `ParseStoryContent.ts` 校验角色存在、姿势与表情存在、字段集合正确，并拒绝图层同时填写图片与代码角色，或把头像对象用在立绘位置、把立绘对象用在头像位置。
- 重逢道具仍可引用 `assets/` 中的 `story-*.png`，例如默认的第二杯咖啡。

## 预览与微调

```sh
npm run character:preview
```

命令构建只读的本地角色设定页并打开浏览器（加 `-- --no-open` 只打印地址）。页面直接读取源码里的角色数据：

- 主预览放大显示当前姿势与表情，可切换全部姿势、表情。
- 一屏列出全部姿势与表情缩略图，以及 32×32 头像的放大和实际 30×30 大小。
- 调色板试看可逐色位取色，实时预览并复制当前调色板 JSON；试看改动不会写回源码，把满意的色值交给 AI 更新 `cafeRegularPalette.ts` 即可。
- 部件分层可单独勾选显示/隐藏每个槽位，用来检查某块矩阵负责什么。
- 呼吸、眨眼可单独开关；下方按宽屏约 190px、窄屏约 92px 的角色显示宽度预览实际观感。
- 参考对照面板会把 `.local/art-references/` 及 `explorations/` 中发现的本地参考图列在下拉框里，与当前立绘并排显示；主预览支持 2×–6× 缩放。
- 质检区显示当前画布、层数、实际用色数、像素总数与眨眼层数，每个分层条目也标出自身色数和像素数。
- 底部「Galgame 咖啡屋模拟」把当前立绘按正式阅读模式 `dialoguePortrait` 的比例与贴底规则叠到咖啡屋背景上，用来预览半身立绘在真实场景中的构图。

修改部件矩阵或调色板后刷新页面即可看到最新结果。预览只用于开发，不进入插件包。

### 高精度 v2 与位图转换器

窗边常客的高精度 v2 已通过视觉验收并接入生产：`.local/art-references/explorations/` 保存图像 API 生成的探索稿（由 Git 忽略），选定母版后通过转换器降采样、去除纯色背景、限色并输出可继续编辑的代码矩阵。生产文件为 `src/features/story/application/characters/cafeRegularV2.ts`（角色 ID 仍为 `cafe-regular`），包含 `quiet`、`smiling`、`looking`、`looking-room`、`surprised`、`shy-blush` 六个表情、闭眼眨眼层与呼吸层；`defaultStory.json` 的房间立绘、台词 `sprite`、重逢 `sprite` 与 `dialoguePortrait` 都指向它。预览页角色下拉框默认显示 v2，选择「少女 v1 旧版」可与参考稿并排对照旧画风。

```sh
npm run art:convert -- --input .local/art-references/explorations/candidate-06-cat-ribbon.png \
  --out .local/art-references/cafeRegularV2Draft.ts \
  --width 192 --height 208 --colors 56 --avatar-size 32 --avatar-crop 0.51,0.39,0.72 \
  --face-rect 0.31,0.24,0.42,0.36 \
  --expressions "quiet=<母版.png>,smiling=<微笑.png>,..." --blink <闭眼.png>
```

转换器输出单文件草稿。审阅后将选定部件更新到同名目录，保留生产注册文件。修像素时，`--file` 可指定 `cafeRegularV2.ts` 或单独的部件文件。批量编辑先校验全部坐标和色位，再写入涉及的部件。

转换器使用本机 Chrome 解码位图并做背景移除与高质量降采样，再在 Node 中做确定性的加权调色板量化；输出只保留透明像素与 56 个代码内色阶。基础 `portrait` 层在五官区域留空，各表情只保存该矩形内的 `face-<表情>` 覆盖部件，因此换表情、眨眼和呼吸不需要复制整张立绘。画风、角色设定与验收清单见 `.codex/skills/pixel-character-art/SKILL.md`。

整幅背景走 `--background` 模式：不做透明背景移除，也不拆五官/头像，直接降采样并量化成一张完整矩阵。

```sh
npm run art:convert -- --background \
  --input .local/art-references/explorations/bg-01-rainy-window.png \
  --out src/features/story/application/backgrounds/cafeNight.ts \
  --width 480 --height 270 --colors 56 --name 雨夜咖啡屋
```

背景编译后按颜色聚合成几十条 SVG 路径，运行时不加载任何背景位图。`CafeAmbience.ts` 在同一 480×270 坐标系上叠加窗内雨丝、玻璃水痕、路灯/吊灯/烛光呼吸和杯口蒸汽；`prefers-reduced-motion: reduce` 时全部动效关闭。背景构图给少女留白：她贴底、中心约 57%、占场景宽 29%，窗外街边路灯与桌面入口路灯是同一母题。

矩阵体检用 `npm run art:audit`（封闭透明洞/孤立深色点的紧凑报告 + 相邻色位建议），修像素用 `--fix --file <ts> --edits <json>` 逐像素改；发丝与脸侧的轮廓缝是设计留白，其余五官内部洞视为转换缺陷。单元测试会守住这条边界。

**未来扩展（预留缝，尚未实现）**：先在同一底图上叠加纯代码的时段光色（清晨冷白、午后暖金、黄昏橙紫、深夜现状），再考虑天气变体（晴/雪/雾），优先纯代码叠加层，必要时才替换底图矩阵。雨夜是已验收的品牌画面，任何扩展都不得静默改换它；动手前先给用户看探索稿或叠加效果。

`dialoguePortrait` 接受代码立绘对象（`character`、`pose`、`expression`）。默认配置使用少女 v2 代码立绘，带有「少女立绘」无障碍名称。编辑器试玩时，台词的 `sprite` 可逐句替换表情。

## 改动与验证

新增表情时，在 `cafeRegularFace.ts` 添加眼部、眉部、嘴部矩阵及偏移，在 `cafeRegular.ts` 的 `expressions` 注册覆盖，再用预览确认。新增姿势或部件时同理，在角色数据里补充矩阵、槽位与摆放；角色数据装配后会在导入时执行 `validatePixelCharacter()`。

```sh
npm run verify:character   # 浏览器检查 SVG 部件、表情替换、调色板、分层显隐、动效开关与实际尺寸
npm run verify:story       # 剧情编辑器试玩与保存
npm run verify:map         # 正式咖啡屋、阅读邀约与地图气泡
```

单元测试见 `tests/pixel-characters.test.ts`（矩阵、色位、编译、表情隔离、覆盖配色、头像）和 `tests/pixel-story-content.test.ts`（内容引用校验、道具素材、房间/重逢/阅读/地图投影）。`npm run verify:character` 会在 `dist/dev/` 留下 `character-preview.png` 与 `character-stage.png`。

## 迁移阶段

1. **角色立绘（少女 v2 已上生产）**：窗边常客已切换为候选 06 猫耳绿缎带方向的 192×208/56 色 v2，含 6 个表情、闭眼眨眼、呼吸层与 32×32 头像；v1 仅留预览对照。见[故事相遇](story.md)。
2. **咖啡屋背景与道具（背景已完成）**：`cafe-night` 代码底图加雨丝、灯光呼吸、蒸汽等纯代码动效已上生产；`story-second-cup.png` 等道具仍待迁移。
3. **商店等边角**：市场背景与商人横幅等剩余自绘位图。

## 全景试览

进入咖啡屋，打开全景，使用顶部「原立绘」切换五种姿势。切回原立绘即可对照，重新进店也会重置。试览不创建新来访，不改变开场台词。四季使用针织色阶和领针变体，沿用同一套服装轮廓。运行 `npm run verify:character` 可生成五张动作截图，运行 `npm run verify:map` 可查看六个时段的光照对照。
