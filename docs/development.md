# 开发与发布

## 目录约定

| 目录                 | 内容                                                                 |
| -------------------- | -------------------------------------------------------------------- |
| `src/`               | 正式插件源码；按功能划分 Domain、Application、Adapters、Presentation |
| `tests/`             | 自动化测试、测试替身与虚构数据                                       |
| `tools/`             | 构建、只读本地服务、浏览器检查及宣传图生成                           |
| `docs/`              | 架构与开发流程说明                                                   |
| `assets/`、`images/` | 插件使用的美术资源和说明截图                                         |
| `dist/`              | 自动生成的安装包、调试模块和离线预览；不提交到仓库                   |

根目录保留 npm / TypeScript / 格式配置、思源插件清单、README、许可证，以及市场需要的图标和预览图。三个 tsconfig 分别检查正式源码、开发工具和测试，全部使用 strict。

`src` 中不放测试或开发服务器。新增测试放 `tests`，维护命令放 `tools`。生成的 JavaScript 和独立 HTML 只写入 `dist`。领域与应用层的依赖边界见 [架构说明](architecture.md)。

## 本地验证

开发基线为 Node.js 22，最低 22.15.0。`.nvmrc` 与 CI 选用 22。首次在仓库根目录运行 `npm ci`。详见[维护清单](maintenance.md)。

| 时机 | 命令 | 范围 |
| --- | --- | --- |
| 改业务规则 | `npm run test:unit` | 最多三个测试文件并行，跳过插件集成测试和安装目录构建 |
| 改单个模块 | `npm run test:unit -- tests/cafe-memory.test.ts` | 可追加文件路径和 `--test-name-pattern=memory` |
| 改插件接线 | `npm test -- tests/plugin-lifecycle.test.ts` | 自动准备一对隔离构建 |
| 提交前 | `npm run check` 通过后运行 `npm run build` | 规模提示、三组类型检查、完整测试、格式检查及正式构建 |
| 合并与发布验收 | `npm run verify:all` | 地图基准、正式和测试构建、全部浏览器专项，含本地原画检查 |

`npm test` 递归发现 `tests/` 下的 `*.test.ts`，全量默认串行。插件级测试文件直接导入 `plugin-harness.js`。运行器识别到该导入时，在独立的 `dist/test-run-*` 下各构建一次正式版和测试版，复用同一对产物检查旧文件清理、安装内容和插件行为，退出时移除临时目录。单独执行插件测试也不读取旧安装包。使用 `test:unit` 指定插件测试时会提示改用 `npm test`。需要更新浏览器预览或安装包时请显式构建。

`npm run check:size` 比较 `origin/main` 下的文件路径，找不到时使用 `HEAD`，没有 Git 元数据时按已有文件处理。TS 新增文件目标 300 行、已有文件 500 行，CSS 600 行。超过目标仅提示，像素数据另列。分层违规会使架构测试失败。

运行 `npm run build` 还会生成独立的 `dist/echo-studio.html` 和示例 `dist/after-rain.json`，不进入安装包。执行 `npm run verify:studio` 检查离线编辑、备份恢复和未知版本保护，执行 `npm run verify:history` 测量虚构编辑器在 5 万条元数据整理期间的输入及分片耗时。性能值依赖运行机器，不代表真实思源编辑延迟。

正式安装包为 `dist/package.zip`，测试包为 `dist/package-test.zip`。构建会先清理对应生成目录，避免旧文件混入。

安装 Chrome 后可执行 `npm run verify:adventure`、`npm run verify:activity`、`npm run verify:chronicle`、`npm run verify:semantic`、`npm run verify:character`、`npm run verify:story` 和 `npm run verify:map`。这些检查使用虚构数据；`verify:character` 在浏览器里检查代码像素角色的 SVG 部件、表情替换、调色板试看、参考对照与动效开关，并输出 `dist/dev/character-preview.png`、`dist/dev/character-stage.png` 和生产 v2 立绘的 `dist/dev/character-v2-stage.png`；`verify:semantic` 生成布局预览，`verify:map` 通过模拟思源 SQL 打开正式语义优先地图并验证布局/缓存写入。

### 代码像素角色预览

窗边常客的立绘、表情和头像由源码里的像素矩阵绘制，说明见[代码像素角色](features/pixel-characters.md)。修改矩阵或调色板时使用本地设定页查看效果：

```sh
npm run character:preview
```

命令会构建只读的预览页并打开浏览器，直接读取 `src/features/story/application/characters/` 中的数据；改完源码刷新页面即可。页面支持切换全部姿势和表情、切换生产 v2 / 旧 v1 角色、逐色位试看调色板并复制 JSON、单独显隐部件层、开关呼吸和眨眼、2×–6× 缩放、参考图并排对照、用色与像素统计，以及按宽屏/窄屏实际角色尺寸预览。加 `npm run character:preview -- --no-open` 只打印地址。预览页和试看的调色板不会写入源码，也不进入安装包。

高精度探索稿转矩阵草稿使用 `npm run art:convert -- --input <png> --out <ts> --width 192 --height 208 --colors 56`；整幅背景加 `--background`（默认 480×270，不移除背景、不拆五官），例如 `npm run art:convert -- --background --input <png> --out src/features/story/application/backgrounds/cafeNight.ts --width 480 --height 270 --colors 56 --name 雨夜咖啡屋`。参考图与探索稿放在 Git 忽略的 `.local/art-references/`，转换器元数据写到 `.local/art-references/conversions/`。画风规范见 `.codex/skills/pixel-character-art/SKILL.md`。

矩阵体检与修像素用 `npm run art:audit`：紧凑报告五官/头像部件内部的封闭透明洞与孤立深色点（附相邻色位建议），不需要把整张矩阵读进上下文；`npm run art:audit -- --fix --file <ts> --edits <json>` 按 `{part,x,y,glyph}` 列表逐像素外科手术式修改。转换器的口袋清除步骤已把五官矩形纳入保护区，避免牙齿/眼白因与背景同色被误清成透明洞。

语义优先布局的开发预览：

```sh
npm run preview:semantic
```

输出 `dist/dev/semantic-layout.html` 和 `dist/dev/semantic-layout.svg`，用同一份虚构 NoteAtlas 对照当前 Seed-first 地图、大陆 / 区域 / 聚落锚点，以及应用约束地形和聚落锚点后的语义优先地图。它只用于开发验证，不进入安装包。

### 世界志素材编辑器

世界志的叙事素材由源码文件 `src/features/world/application/chronicle/defaultChronicle.json` 提供。开发时可启动本地编辑器：

```sh
npm run chronicle:editor
```

命令会构建编辑器、启动仅监听 `127.0.0.1` 的临时服务，并自动打开浏览器。编辑器直接读写上述源码文件，编辑后自动保存；`Ctrl+S` 立即保存。服务不会写 `dist`、不会访问 SiYuan 工作区，也不接受任意目标路径。

保存后需要重新执行 `npm run build` 或部署命令，改动才会进入插件。配置结构、字段和校验规则见 [world/chronicle.md](world/chronicle.md)。

### 直接部署到思源插件目录

开发时不必手动复制 `dist/gamify-for-siyuan`：

```sh
npm run deploy -- --to "<工作空间>/data/plugins/gamify-for-siyuan"
```

实际部署默认会先执行正式构建，再把 `dist/gamify-for-siyuan` 的文件同步到目标目录。

| 选项          | 作用                                       |
| ------------- | ------------------------------------------ |
| `--to <path>` | 目标插件目录；也可把路径作为第一个位置参数 |
| `--no-build`  | 跳过构建，直接同步现有 `dist`              |
| `--test`      | 使用测试构建 `dist/test/gamify-for-siyuan` |
| `--dry-run`   | 使用已有产物预演，不构建、不写入，搭配 `--clean` 会列出待清理文件                         |
| `--clean`     | 删除目标中源构建不存在的旧文件             |
| `--force`     | 目标目录不像插件目录时仍继续               |

注意：

- 预演前先执行 `npm run build`，测试版用 `npm run build:test`。预演命令为 `npm run deploy -- --dry-run --clean --to "<工作空间>/data/plugins/gamify-for-siyuan"`。核对后可用 `--no-build` 部署同一份产物。
- 目标必须位于 `dist/` 之外，且不能是仓库根目录或磁盘根目录。
- 如果目标文件被思源占用，脚本会提示先在思源中停用插件，或退出思源后重试。
- `--clean` 会删除目标中的旧文件，但保留 `.git`、`.svn` 和 `node_modules`。

## 可观测性与 AI 协作调试

复杂 UI 问题不要只靠“看起来没反应”描述。优先给功能加**有限长度、结构化、仅本地**的调试日志。

### 约定

1. 使用稳定的前缀，例如 `[gamify-map]`。
2. 记录事件名和关键上下文，而不是拼一长段自然语言。
3. 保留最近 N 条（当前地图是 200 条），避免无限增长。
4. 同时写入 `console.debug` 和一个全局数组，方便用户直接回传。
5. 不记录凭据、笔记正文或任何敏感内容。

地图交互的示例实现：

```ts
mapDebug('click', { hit: true, targetKind: 'page' });
mapDebug('open-note', { opened: true, durationMs: 238 });
```

日志保存在：

```js
window.__gamifyMapLog
```

### 让用户提供有效信息

请用户在浏览器控制台执行：

```js
copy(JSON.stringify(window.__gamifyMapLog, null, 2))
```

然后把结果贴回来。这样能同时看到：

- 事件是否触发
- 命中的是页面、故事标记、缩放控件还是地图背景
- 笔记本、标签、页面和引用的数量
- 打开笔记是否返回成功
- 是否走了缓存或后台任务
- 失败的错误类别和耗时

`mapDebug()` 只接受源码中列出的脱敏字段，并在写入前再次按白名单过滤。不要传入
页面 ID、块 ID、笔记标题、正文、标签原文、筛选 ID、种子或原始错误文本。

### 适用场景

- 点击/悬停/拖拽没有反应
- 事件命中了错误元素
- 缓存命中与后台任务状态不明确
- Worker 与主线程回退难以判断

埋点应保持低噪声：只在状态变化时记录，不要在每个 `pointermove` 上刷日志。

地图缓存可查看 `stale-cache-hit`、`fingerprint-cache-hit`、`fingerprint-miss`、
`fingerprint-failed`、`refresh-scheduled` 和 `refresh-started`。
`stale-cache-hit` 表示已经先显示上次地图，随后才做指纹校验；`fingerprint-miss`
表示进入刷新策略，`refresh-scheduled` 记录延迟毫秒数，`refresh-started` 表示后台
刷新真正开始；`fingerprint-failed` 表示当前内核不支持该优化而回退。

### 地图开发者命令

地图打开后，控制台可使用：

```js
window.__gamifyMapDev.refresh(); // 强制立即刷新，忽略智能延迟和冷却
window.__gamifyMapDev.resetView();
window.__gamifyMapDev.exportSvg();
window.__gamifyMapDev.exportPng();
window.__gamifyMapDev.exportLarge();
window.__gamifyMapDev.exportSnapshot();
window.__gamifyMapDev.importSnapshot(jsonOrObject);
window.__gamifyMapDev.print();
window.__gamifyMapDev.toggleFullscreen();
window.__gamifyMapDev.filters();
window.__gamifyMapDev.showFilters(true);
window.__gamifyMapDev.setFilters(['notebook-id'], ['tag']);
window.__gamifyMapDev.setMapMode('seed'); // 开发者回退到 Seed-first
window.__gamifyMapDev.setMapMode('semantic'); // 恢复语义优先
window.__gamifyMapDev.mapMode(); // 查看当前模式
```

这些命令用于开发测试，不占用普通用户的操作区。

## 发布

1. 确认 `package.json`、`package-lock.json` 和 `plugin.json` 的版本一致；根据实际发布决定新版本号。
2. 运行 `npm run check`、`npm run build` 和 `npm run verify:all`，在思源中安装正式包，检查奖励入账、连接设置与角色面板。
3. 检查待提交文件，提交源码、锁文件及文档，不提交 `dist`、`node_modules` 或 `.local`。
4. 确认同一提交的两类 CI 都已成功。推送与版本一致的 `v版本号` 标签。Release 工作流会安装锁定依赖、执行完整检查、构建正式包，并创建附带安装包的草稿 Release。
5. 核对草稿内容和安装包后再发布。

推送和 PR 在 Linux 和 Windows 上独立执行基础检查与浏览器任务。基础任务运行完整检查、地图基准和两种构建。浏览器任务先执行 `npm run build`，再执行 `npm run verify:browser`，使用 Edge 和虚构数据，包含角色及 `npm run verify:adventure:offline`。离线模式拦截公共角色素材请求并返回本地占位图，保留交互与布局断言。检查原画时运行 `npm run verify:adventure`，缺少缓存时需要访问公共素材服务器。CI 上传 Linux 构建的正式、测试两个安装包。本地打包不会创建标签或发布 Release。

## 本地诊断日志

如果委托没有推进、光标效果没有出现或奖励没有结算，请在出现问题的设备上打开插件的连接设置，选择「导出诊断日志」，将下载的 JSON 文件和问题的大致发生时间一起发给开发者。桌面端和移动端分别保留最近 5000 条事件，最多保留 30 天，保存在各自客户端的本地存储中。写入失败时，当次会话仍可导出内存记录，文件中的 `storage` 字段会标记为 `memory`，`storageErrorKind` 会区分配额不足、不可用和损坏。

导出文件为 `version: 3`，包含：

- `plugin`：插件版本和生产/测试构建。
- `runtime`：前端类型（例如 `browser-desktop`）、安全上下文、Web Locks、`crypto.randomUUID`、Worker、本地存储、减少动态效果和访问来源类别，不记录原始地址。
- `session`：本次会话标识、开始时间和主写窗口角色。
- `summary`：最近一次启动结果、最近错误、事件数量、扫描失败数、奖励状态变化数和保留策略。
- `current`：导出时刻的插件、写窗口、编辑器、扫描、奖励队列、连接和活动账本状态。
- `entries`：事件时间线。

启动会记录 `writer.started`、每个阶段的 `writer.stage`、`writer.ready`，失败时记录带 `stage`、错误 `kind`、耗时和稳定支持码的 `writer.failed`。界面的启动错误会附带类似 `GM-WRITER-PROGRESS-TIMEOUT` 的诊断码，便于用户直接回传。

思源文件、SQL 和 Habitica 请求会以 `transport` 事件记录归一化端点、超时配置、耗时、HTTP 状态和结果；只记录失败请求和慢请求，避免刷屏。Todo 扫描、奖励结算与重连、活动账本、连接状态、光标抑制原因和金币效果也会写入结构化事件。编辑进入进度链路时记录 `edit.tracked`；若因插件卸载、非主写窗口或持久化失败被安全跳过，则记录 `edit.skipped` 及 `reason`。持久化失败和经主文件/备份校验确认的外部进度更新造成的自动奖励暂停分别记录为 `progress.blocked` 的 `persist-failed` 与 `external-change`；校验读取本身失败记录为 `progress.verify` 错误，不会仅凭存储通知暂停写入。地图打开和筛选以 `map` 事件记录 `seed`、`semantic`、`fingerprint`、`cache`、`collect`、`references`、`generate`、`render` 阶段，不记录页面 ID 或标题。连续 60 秒内相同来源、类型、操作和名称的错误合并为一条，用 `count` 与 `lastAt` 表示次数和最后发生时间。

开发时可在 Console 搜索 `[gamify] diagnostic`，也可按导出文件的 `at` 时间戳关联事件。非发布环境还可以使用：

```js
window.__gamifyDiagnostics.summary();
window.__gamifyDiagnostics.export();
window.__gamifyDiagnostics.download();
```

导出只包含结构化诊断，凭据、笔记内容、块 ID、请求体、响应体和原始错误文本不进入导出文件。奖励审计 `reward-audit.json` 也只写入固定动作、奖励状态和汇总字段。旧版本留下的审计自由文本会在下一次成功写入时移除。

## 咖啡屋数据导出（开发用）

咖啡屋的来访记录随思源工作空间同步，记忆条目和反应轨迹保存在当前设备。开发时在思源桌面端打开 DevTools Console，使用与诊断日志同类的全局接口：

```js
window.__gamifyCafe.summary(); // 只有计数和开关状态，不含文本
window.__gamifyCafe.export(); // 返回 JSON 字符串，不落盘
window.__gamifyCafe.download(); // 下载 gamify-cafe-<时间>.json
window.__gamifyCafe.download({ notes: true }); // 连同读到的笔记片段一起导出
window.__gamifyCafe.download({ diagnostics: true }); // 附带结构化诊断报告
```

导出文件为 `version: 1`，包含：

- `plugin`：插件版本和生产/测试构建。
- `preferences`：咖啡屋的本地偏好，包括丰富回应实验开关、记忆与最近页面共享、主动留话节奏和开发工具开关。OpenAI-compatible 的 Base URL、模型和 API Key 不在此导出中。
- `counts`：来访、条目、记忆和反应轨迹数量。
- `visits`：来访记录（玩家的话、少女的回应、动作和时刻事件）。
- `memory`：结构化记忆条目（含模型返回 `remember` 时保存的 `kind: remembered` 条目）。默认不含来源为 `reading` 的笔记片段，传 `{ notes: true }` 才包含。
- `traces`：每轮反应轨迹（`source` 为 `local` 或 `model`、情绪分、关键词、命中的记忆或页面、选中的表情、emoji 或模型对白、动作）。
- `diagnostics`：仅在 `{ diagnostics: true }` 时附带，内容与 `__gamifyDiagnostics.export()` 相同。

导出只在开发者主动调用时生成，不会自动上传或定时写入；接口在生产构建中同样注册，但界面上没有任何入口。
