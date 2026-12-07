# M2 · 规模与运行时

## 1. 目标

笔记很多时，打开地图不再像卡死；重复打开不应重新付出完整采集成本；所有长任务都能看到进度并取消。

**公开试用门槛**：

- 1 万页规模下，采集和生成都不冻结 UI。
- 重复打开显著快于首次。
- 用户能看到真实进度，而不是长时间停在“正在采集……”。

## 2. 基线问题

改造前，`readNoteLinks()` 按 256 条引用分页，每页重新执行完整聚合：

| 数据规模 | API 调用 | 采集耗时 | 其中引用查询 |
| --- | ---: | ---: | ---: |
| 2,000 页 / 5 万引用对 | 231 | 13.2 s | 13.0 s |
| 5,000 页 / 12.5 万引用对 | 572 | 93.2 s | 92.8 s |

问题不是“网络慢”，而是同一份聚合被重复扫描。生成阶段约 1–2 秒，且同步占用主线程。

## 3. 工作流

### 3.1 数据采集（已落地）

`MapPanel` 不再拉取全部 `NoteLink`，改为两阶段：

1. `collectNoteAtlas(post, { references: 'summary' })`
   - 读取笔记本、页面、字数、标签、附件；
   - 一次查询得到每个页面的入链总数；
   - 一次查询得到去重后的页面引用对数；
   - 不物化引用边。
2. `readNoteLinksBetween(post, notebookIds, selectedPageIds)`
   - 只为入选聚落（通常 ≤30 个页面）读取边；
   - 一次查询完成，最多 256 个端点一批。

新增接口：

| 接口 | 用途 |
| --- | --- |
| `readIncomingCounts` | 每页入链总数，用于排序 |
| `readReferenceSummary` | 一次扫描返回总引用对数和跨笔记本页面对分布 |
| `readNoteLinksBetween` | 只为选定页面读取边 |

`NoteAtlas.referenceCount` 与 `NotePage.incomingReferences` 让投影在“只有汇总、没有全量边”时仍然确定。

**实测**：5,000 页 / 12.5 万引用对，summary 采集约 1.04 秒，选定 30 个聚落的边查询约 4 ms。

### 3.2 进度与取消（已落地）

采集器新增：

- `onProgress(message)`：笔记本发现、文档分页、页面统计、引用汇总、聚落边读取。
- `shouldStop()`：在每个批次前检查，抛出 `AbortError`。

`MapPanel` 使用运行令牌：

- 关闭面板不会取消当前采集或生成；任务会继续在后台完成并写入缓存，避免用户重新打开时从头开始。
- 插件卸载会递增令牌、触发 `AbortController` 并终止 Worker。
- 旧任务不会覆盖更新后的任务状态。
- 再次打开会复用会话快照，或等待当前后台任务完成；插件卸载时旧任务会被中止。

### 3.3 异步生成边界与 Worker（已落地）

`WorldMapGenerator` 现在同时提供同步 `generate()` 与异步 `generateAsync()`：

```ts
interface WorldMapGenerator {
  generate(command: GenerateWorldMapCommand, log?: LogSink): GenerateWorldMapResult & { svg: string };
  generateAsync(
    command: GenerateWorldMapCommand,
    options: { signal?: AbortSignal; onProgress?: LogSink },
  ): Promise<GenerateWorldMapResult & { svg: string }>;
}
```

`generateAsync()` 先让出一个宏任务、检查 `AbortSignal`，然后在主线程执行同步管线，作为 Worker 不可用时的回退。

真正的 Worker：

- `worldWorker.ts` 在 Worker 中装配生成器并回传 SVG / timings / 阶段进度。
- 构建时把 Worker bundle 注入主包；运行时用 Blob URL 创建 Worker。
- `WorldWorkerClient` 负责消息、进度、取消和错误。
- Worker、Blob 或 CSP 不可用时，自动回退 `generateAsync()`。
- 插件卸载会终止当前 Worker；关闭面板只隐藏结果，后台任务可继续完成。

要求：

- `GenerateWorldMapCommand` 必须可结构化克隆。
- Worker 只返回 `svg` 或可序列化的 `MapDrawing`，不返回 `WorldMap` 图结构。
- 主线程提供取消和阶段进度。
- Worker 不可用时回退同步实现。

实现说明：

- 构建时用独立 esbuild 入口产出 Worker bundle，再注入主包；运行时通过 Blob URL 创建 Worker。
- 取消当前以终止 Worker / 丢弃结果为主，采集阶段会在批次边界检查取消。
- Worker、Blob 或 CSP 不可用时，主线程回退路径仍然可用。

### 3.4 缓存与持久化（已落地）

正式快照保存主数据，SVG 只作为可重建的派生缓存：

```text
{
  version: 1,
  seed,
  semanticsVersion,
  options,
  semantics
}
```

缓存 key：

- 页面 id 集合 + 页面更新时间 + 引用总数 + 生成选项。
- 快速 key 使用笔记指纹 + 持久化世界种子 + 地图模式 / 布局 digest + 画布参数。

策略：

- 快速指纹：`readNoteAtlasFingerprint()` 只做一次页面聚合和一次引用对数查询；key 包含笔记本目录、页面 id 集合、页面更新时间、标题/路径长度、标签/附件计数、引用总数和画布参数。
- 打开地图时先查指纹缓存；命中时直接显示上次 SVG，不再采集页面、标签、附件和入链明细。
- 未命中才执行完整 summary 采集；生成后同时缓存 SVG 和 `seed + semantics + options` 快照，导出大图仍可从缓存恢复命令。
- 会话快照：5 分钟内关闭再打开直接复用，不重新检查指纹。
- `MapCache` 内存与文件条目保留 30 天，指纹 key 变化会立即失效；5 分钟后重新打开仍可能命中同一份未变化的内容。
- 文件缓存：TTL 30 天，已接入 `/data/storage/petal/<plugin>/world-map-cache.json`；指纹 key 变化会自动失效，因此重复打开不必重新扫完整库。
- 世界种子：`/data/storage/petal/<plugin>/world-seed.json`，不随地图缓存 TTL 或笔记结构变化；页面和引用的变化只更新语义层。
- 文件只保存一个 `key + storedAt + svg + timings + snapshot` 的缓存文档，不是主数据。
- 读取时校验版本、key、TTL、SVG 大小和安全标记；损坏或可疑内容直接忽略。
- 写入失败不影响地图展示。

升级后的第一次打开仍需要完整采集一次，因为旧缓存没有指纹；之后同一份笔记内容会走快速路径。笔记内容或引用关系变化时，指纹会变化并触发重新生成。

### 3.5 失败与空状态（已落地）

- 未连接/无笔记：提示无法生成。
- 采集取消：不显示错误，不覆盖新任务状态。
- 离线：提示当前处于离线状态。
- 网络失败：提示无法连接思源接口。
- 权限错误：提示检查工作空间权限。
- 其他思源 API 错误：保留原始错误信息。
- 生成失败：保留面板与返回按钮，错误信息可读。
- 关闭后再次打开即可重试；开发者可用 `window.__gamifyMapDev.refresh()` 强制绕过缓存。

失败后关闭再打开会重新发起采集与生成；被中止的旧任务不会覆盖新任务状态。

### 3.6 可重复性能基线（已落地）

```bash
npm run benchmark:world -- --assert
```

默认构造 5,000 页 / 25 引用每页的模拟思源 SQLite，测量：

- summary 采集
- 语义投影
- 入选聚落边查询
- 同步生成（Worker 内部使用同一条管线）

当前基线（本机 Node）：

| 阶段 | 耗时 |
| --- | ---: |
| 指纹查询 | 0.5 s |
| summary 采集 | 1.2 s |
| 语义投影 | 26 ms |
| 语义图 + 布局 + 约束 | 约 15 ms |
| 30 个聚落边查询 | 5 ms |
| 地图生成 | 1.4 s |
| 语义约束地图生成 | 约 0.7 s |

`--assert` 会在采集、边查询或生成明显退化时失败。GitHub Actions 的 `check.yml` 已执行同一命令。

## 4. 验收标准

| 项目 | 目标 |
| --- | --- |
| 1 万页 summary 采集 | 不冻结 UI，进度可见 |
| 引用边读取 | 只读取入选聚落，通常 1 次查询 |
| 关闭面板 | 下一次打开不被旧任务阻塞 |
| 生成 | Worker 化后主线程不长时间阻塞 |
| 重复打开 | 命中缓存时显著快于首次 |
| 失败 | 可取消、可重试、错误信息可读 |

## 5. 任务清单

- [x] summary 引用采集
- [x] 页面入链汇总
- [x] 引用对总数
- [x] 按聚落读取引用边
- [x] 采集进度回调
- [x] 采集取消
- [x] 生成异步 API / 取消边界
- [x] 内存缓存与内容 key
- [x] 轻量指纹与打开前缓存检查
- [x] 工作空间文件缓存
- [x] 生成 Worker（带同步回退）
- [x] 重新打开 / 开发者强制刷新入口
- [x] 错误分类与离线提示
- [x] 可重复性能基线脚本
- [x] 性能基线进入 CI

## 6. 风险

| 风险 | 应对 |
| --- | --- |
| summary 与 full 的种子不一致 | `referenceCount` 优先；full 模式也记录同一计数 |
| 入选聚落变化导致路线变化 | 先投影聚落，再取边；顺序固定 |
| Worker 构建破坏插件包 | 先做异步边界与回退，再逐平台接入 |
| 缓存读到旧笔记 | key 必须包含页面更新时间/引用总数；提供重新生成 |
