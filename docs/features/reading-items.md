# 阅读邀约（ReadingItem）

阅读邀约是咖啡馆和地图角色的非量化内容。它回答“接下来可以读哪一页”，
不产生目标、完成状态或 Habitica 奖励。协会委托仍然由 `features/task` 负责。

## 当前阶段

M0–M7 已落地：

- SiYuan 浏览事件已确认可用；
- 阅读窗口、角色选择器、时段与冷却已实现；
- 本地状态存储和页面信号读取已实现；
- 咖啡馆已改为单角色 ReadingItem 体验，不显示旧任务进度或回报；
- 地图已改为三位角色的 ReadingItem 体验，04:00 重置、消耗和冷却生效；
- 旧故事任务引擎、`story:*` 任务运行和编辑器任务判定已退役；
- 旧剧情约定只保留给剧情编辑器试玩，生产界面不再使用。
- 角色名称、地图头像和阅读模式招呼来自故事配置；无推荐和换人时都有反馈。

最终验收覆盖 `npm run check`、`npm run build`、`npm run verify:map`、
`npm run verify:story` 和 `npm run verify:semantic`。地图/咖啡馆浏览器验证使用
虚构笔记和账户，不请求真实 Habitica 数据。

## 咖啡屋交谈与推荐

进屋时展示室内全景和当前角色的「和某某聊聊」按钮。打开交谈后，场景稍微压暗，半身立绘贴在场景下沿，台词显示在下方。收起对话或按 `Esc` 会恢复全景，并将键盘焦点还给交谈按钮。

「去看看这一页」是独立入口，有推荐时进屋即可点击。暂时没有推荐时可以先和少女交谈。翻过笔记后在同一时段回来，咖啡屋会重新检查是否已有合适的页。第一次给出推荐时可能更换来客，界面会提示新来客。

在地图上打开推荐页后，界面会在邀约记录保存成功时确认。如果笔记已经打开、邀约记录保存失败，头像仍在地图上，卡片会说明发生了什么。

## SiYuan 事件

插件监听：

- `loaded-protyle-static`
- `switch-protyle`

事件 detail 中的 `protyle.block.rootID` 是页面 ID。桌面和移动端编辑器都会发送
这两个事件。重复的初始加载事件由 `ReadingFlow` 在 5 秒内按页面去重。

## 数据流

```text
protyle 事件
  → ReadingFlow
  → ReadingWindow
  → ReadingSignalReader（仅窗口内页面）
  → CharacterSelector
  → CafePresence / MapPresence
```

窗口只保存页面 ID、最近访问时间和打开/编辑次数，不保存正文。页面信号在需要
冻结在场状态时才读取，并且只查询窗口内页面。

## 选择规则

生产启用角色名单暂时只有少女（`ReadingTypes.ts` 的
`productionReadingCharacterIds`）：候选过滤、咖啡馆加权选择和地图在场都按名单
生效，旧存档里其他角色的在场状态会在下次核对时让位给名单内角色。以下其余
角色的规则保留在领域层，加回名单即可恢复。

- 少女：情感词密度；深夜提高权重；强情感页面可触发 interrupt。
- 旅伴：长笔记、结构失衡。
- 羊女士：极少块数、Table/Image 密度。
- 公共：大量块但没有足够标题层级；模板、索引、导航和归档页排除。

咖啡馆基础权重为少女 0.6，其余按窗口需求分配。首次选中推荐后，角色和推荐在当前时段内保持稳定，强情感触发仍可在同一时段覆盖一次。
地图每天本地时间 04:00 重置，未点击的角色保持原位；明确打开推荐页后进入
2 小时或 5 个不同页面的冷却。

咖啡馆推荐在时段内不重选，但会记住「已读」：导演层用阅读窗口判断推荐页是否在
选定之后被打开过（`CafePresence.itemOpened`，不新增存储），卡片随之改为
「记得你翻过那页 / 再读一眼」，对话末尾可追加作者配置的已读回应。地图标记则
在打开后消耗并进入冷却，两边语义各自保持。

少女也属于地图候选角色，不再只出现在咖啡馆；当前名单下她是唯一的地图阅读
邀约来源。没有推荐页时咖啡屋仍由少女招待，并提示「少女手边还没有推荐页」。

## 代码位置

| 路径 | 职责 |
| --- | --- |
| `src/features/story/domain/ReadingWindow.ts` | 有界阅读窗口 |
| `src/features/story/domain/ReadingTypes.ts` | 角色 ID、阅读理由与生产启用角色名单 |
| `src/features/story/domain/ReadingSignal.ts` | 页面结构、情感和权重 |
| `src/features/story/domain/ReadingSelection.ts` | 角色候选与加权选择 |
| `src/features/story/domain/ReadingSchedule.ts` | 时段、04:00 日界与冷却 |
| `src/features/story/domain/ReadingPresence.ts` | 咖啡馆/地图在场状态 |
| `src/features/story/application/ReadingDirector.ts` | 读取信号并冻结在场状态 |
| `src/features/story/adapters/LocalReadingStateStore.ts` | 版本化本机存储 |
| `src/adapters/siyuan/SiYuanReadingSignalReader.ts` | 窗口页面信号查询 |
| `src/plugin/readingFlow.ts` | 浏览事件采集 |
| `src/features/story/presentation/StoryRoom.ts` | 单角色咖啡馆与 ReadingItem 展示 |
| `src/presentation/map/MapReading.ts` | 地图 ReadingItem 标记、气泡和消耗 |
| `src/features/story/presentation/readingCopy.ts` | 阅读理由和缺省角色视觉 |
| `tools/verify-reading-cafe.ts` | 单角色咖啡馆浏览器验证 |
| `tools/verify-reading-map.ts` | 地图 ReadingItem 浏览器验证 |

## 边界

- 阅读窗口和在场状态先按本机保存，不做跨设备同步。
- 地图 Item 只从当前可见聚落中选页；任意页面锚点需要另立地图层。
- 正文和情感词不进入诊断日志或持久化状态。
- 编辑采集通过 `ReadingFlow.recordEdit()` 接入现有编辑记录，只记录当前页面 ID，
  不读取正文。
