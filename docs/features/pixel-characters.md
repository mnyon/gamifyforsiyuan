# 代码像素角色

剧情角色的立绘、表情和头像由源码中的像素矩阵绘制，不再要求每个姿势都准备一张 PNG。首个落地的角色是咖啡屋的窗边常客（少女）：她的房间立绘、四种表情、地图头像和阅读邀约头像都已走代码渲染。羊女士、旅伴以及咖啡屋背景、道具和商店素材仍使用位图，按阶段迁移。

Habitica 角色面板里的官方远程图层属于玩家账户外观，不在此范围内。

## 设计边界

- **低分辨率像素风**：房间立绘画布为 88×108，地图与阅读头像为独立的 32×32 小画布；整数像素、硬边缩放，靠细节密度而不是提高分辨率。
- **字符矩阵即源文件**：每个部件是一段可读文本，`.` 透明，其余字符是语义色位。矩阵直接写在 TypeScript 数据文件里，不引入二进制或压缩格式。
- **语义色位与角色调色板**：字符只表示材质角色（如 `h` 头发底色、`c` 主衣料、`a` 点缀绿、`#` 描边），具体色值由角色自己的调色板提供。换配色只改调色板，同一部件可在不同角色身上换色。
- **纸娃娃分层**：姿势决定使用哪些部件变体及摆放偏移；表情只覆盖眼、眉、嘴等槽位，其余部件与位置不变。通用部件被多个角色复用后再提升进共享库。
- **动效只作点睛**：当前只有上半身呼吸起伏、定时眨眼和表情替换；不做全身骨骼动作。`prefers-reduced-motion: reduce` 时关闭动画。

## 源码位置

| 文件 | 职责 |
| --- | --- |
| `src/features/story/domain/PixelCharacter.ts` | 语义色位表、部件/姿势/表情/头像类型，以及矩阵、色位、槽位与画布范围校验 |
| `src/features/story/domain/PixelArtwork.ts` | 把部件与姿势编译成带颜色的像素横向游程（纯函数，可在 Node 测试） |
| `src/features/story/application/PixelCharacters.ts` | 代码角色注册表，按角色、姿势、表情编译立绘或头像 |
| `src/features/story/application/characters/cafeRegular.ts` | 窗边常客的姿势、表情覆盖、眨眼部件和头像装配 |
| `src/features/story/application/characters/cafeRegularPalette.ts` | 少女的调色板：粉色主色、绿色点缀 |
| `src/features/story/application/characters/cafeRegularPortrait*.ts` | 坐姿立绘的部件矩阵分组（椅子、头发、服装、手臂、书等） |
| `src/features/story/application/characters/cafeRegularFace.ts` | 各表情的眼、眉、嘴及闭眼部件 |
| `src/features/story/application/characters/cafeRegularAvatar.ts` | 32×32 头像各图层 |
| `src/features/story/presentation/PixelCharacterArt.ts` | 把编译结果拼成内联 SVG：每个部件一个 `<g>`，每个像素游程一个 `<rect>` |
| `src/features/story/presentation/StoryArt.ts` | `storyVisual()` 统一渲染旧 PNG 与代码角色；`updateStoryVisual()` 原地替换表情 |
| `src/features/story/presentation/story.css` | SVG 尺寸与呼吸、眨眼关键帧 |

少女的坐姿部位顺序为：椅子 → 后发 → 腿与鞋 → 裙子 → 上衣 → 绿书 → 手臂 → 头 → 前发 → 眉 → 眼 → 嘴 → 绿发结。其中椅子、后发、腿和裙子为静止层，其余随呼吸层上移 1px；`quiet`、`looking`、`looking-room` 带闭眼眨眼图层，`smiling` 的笑眼本身就是闭眼弧线，不再叠加眨眼。

## 故事内容里的引用

内容格式采用双轨兼容：旧 `story-*.png` 文件名继续合法，也可以填写代码角色对象。

```json
{
  "character": "cafe-regular",
  "pose": "seated",
  "expression": "quiet",
  "x": 43,
  "y": 24,
  "width": 25
}
```

- 立绘图层、台词 `sprite`、重逢 `sprite` 接受代码立绘对象（`character` + `pose` + `expression`），可带图层摆放字段。
- `mapAvatar`、地图气泡 `avatar` 和阅读头像接受代码头像对象：`{ "character": "cafe-regular", "view": "avatar" }`。
- `defaultStory.json` 中窗边常客的以上字段已全部改为代码引用；羊女士和旅伴继续使用旧 PNG 字符串。
- `ParseStoryContent.ts` 校验角色存在、姿势与表情存在、字段集合正确，并拒绝图层同时填写图片与代码角色，或把头像对象用在立绘位置、把立绘对象用着头像位置。
- 迁移期间 `assets/story-regular-*.png` 仍保留给旧草稿和编辑器兼容；默认内容不再引用它们。三位角色与场景全部迁完后再删除旧文件与旧分支。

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

### 高精度 v2 草稿与位图转换器

窗边常客的高精度 v2 走并行草稿路线：`.local/art-references/explorations/` 保存图像 API 生成的探索稿（由 Git 忽略），选定母版后通过转换器降采样、去除纯色背景、限色并输出可继续编辑的代码矩阵草稿。当前草稿位于 `src/features/story/application/characters/cafeRegularV2Draft.ts`，已包含 `quiet`、`smiling`、`looking`、`looking-room`、`surprised`、`shy-blush` 六个表情、闭眼眨眼层与呼吸层；在预览页角色下拉框选择「少女 v2 草稿」即可与参考稿并排查看；它尚未接入 `defaultStory.json`，生产仍显示 v1。

```sh
npm run art:convert -- --input .local/art-references/explorations/candidate-06-cat-ribbon.png \
  --out src/features/story/application/characters/cafeRegularV2Draft.ts \
  --width 192 --height 208 --colors 56 --avatar-size 32 --avatar-crop 0.51,0.39,0.72 \
  --face-rect 0.31,0.24,0.42,0.36 \
  --expressions "quiet=<母版.png>,smiling=<微笑.png>,..." --blink <闭眼.png>
```

转换器使用本机 Chrome 解码位图并做背景移除与高质量降采样，再在 Node 中做确定性的加权调色板量化；输出只保留透明像素与 56 个代码内色阶。基础 `portrait` 层在五官区域留空，各表情只保存该矩形内的 `face-<表情>` 覆盖部件，因此换表情、眨眼和呼吸不需要复制整张立绘。画风、角色设定与验收清单见 `.codex/skills/pixel-character-art/SKILL.md`。

`dialoguePortrait` 现已接受代码立绘对象（`character`、`pose`、`expression`）或旧 PNG 文件名，正式阅读模式可以直接复用同一套 `storyVisual()` 渲染；默认内容在 v2 视觉验收前仍指向 v1 与现有 PNG。

## 改动与验证

新增表情时，在 `cafeRegularFace.ts` 添加眼部、眉部、嘴部矩阵及偏移，在 `cafeRegular.ts` 的 `expressions` 注册覆盖，再用预览确认。新增姿势或部件时同理，在角色数据里补充矩阵、槽位与摆放；角色数据装配后会在导入时执行 `validatePixelCharacter()`。

```sh
npm run verify:character   # 浏览器检查 SVG 部件、表情替换、调色板、分层显隐、动效开关与实际尺寸
npm run verify:story       # 剧情编辑器试玩与保存
npm run verify:map         # 正式咖啡屋、阅读邀约与地图气泡
```

单元测试见 `tests/pixel-characters.test.ts`（矩阵、色位、编译、表情隔离、覆盖配色、头像）和 `tests/pixel-story-content.test.ts`（内容引用校验、双轨兼容、房间/重逢/阅读/地图投影）。`npm run verify:character` 会在 `dist/dev/` 留下 `character-preview.png` 与 `character-stage.png`。

## 迁移阶段

1. **角色立绘（v1 切片完成，v2 风格升级进行中）**：窗边常客 v1 保持默认可用；v2 选定候选 06 猫耳绿缎带方向，已产出 192×208/56 色草稿矩阵、6 个表情覆盖层、闭眼眨眼、呼吸层与 32×32 头像草稿。下一步接入 Galgame 式半身咖啡屋布局并完成视觉验收，通过后再切换默认并推广到羊女士和旅伴。
2. **咖啡屋背景与道具**：`story-cafe.png`、`story-second-cup.png` 等改为代码绘制。
3. **商店等边角**：市场背景与商人横幅等剩余自绘位图。
