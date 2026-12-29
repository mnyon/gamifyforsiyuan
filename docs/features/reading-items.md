# 阅读邀约（ReadingItem）

阅读邀约是咖啡馆和地图角色的非量化内容。它回答“接下来可以读哪一页”，
不产生目标、完成状态或 Habitica 奖励。协会委托仍然由 `features/task` 负责。

少女从最近浏览的笔记里选一页，邀约出现在世界地图的聚落旁。阅读窗口和邀约保存在本机。

## 咖啡屋交谈与推荐

少女以右侧窄栏出现，上方是场景，下方是「她的角落」。再点路灯、按 `Esc`
或点「出门」即可关闭，详见[故事相遇与咖啡屋](story.md)。

如果受邀页在当前地图上有通往其他聚落的真实引用，可以点「沿着她的书签走」。路线会重新读取引用，最多四站。仅预览或打开其他站点不消耗邀约，成功打开起点才记录邀约。切换起点或离开路线会解除本次引导。

从少女的地图气泡点「去读这一页」打开笔记，再进咖啡屋时她会提到这页来自地图推荐。
允许读取最近读写的页面且能取得标题时，回声会带上笔记名。她会按地图邀约的缘由接一句，例如长页聊书签、图表页聊阅读顺序。只有晚于上次来访的打开记录会触发这句接续。跨日读写过的页面还可能让她在地图上认出老地方，见[咖啡屋记忆](story.md)。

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
  → ReadingSelection
  → CafePresence / MapPresence
```

窗口只保存页面 ID、最近访问时间和打开/编辑次数，不保存正文。页面信号在需要
冻结在场状态时才读取，并且只查询窗口内页面。

## 选择规则

候选页按情感词密度、结构缺口和图表密度排序，排除模板、索引、导航和归档页。
从得分前五的候选页里按分数加权抽取。咖啡屋的推荐在当前时段内固定。
当前时段读过三个不同的强情感页面后，下次进屋会触发一次强情感来访。

地图每天本地时间 04:00 重置。未打开的邀约保留在原位。打开推荐页后，头像隐藏，
再次邀约需等待两小时或再浏览五个不同页面。

少女可以在再进咖啡屋时注意到已打开的邀约或最近的编辑。没有合适的推荐页时，
仍可打开咖啡屋查看回声流。

## 代码位置

| 路径 | 职责 |
| --- | --- |
| `src/features/story/domain/ReadingWindow.ts` | 有界阅读窗口 |
| `src/features/story/domain/ReadingTypes.ts` | 角色 ID、阅读理由与校验 |
| `src/features/story/domain/ReadingSignal.ts` | 页面结构、情感和权重 |
| `src/features/story/domain/ReadingSelection.ts` | 少女的候选页与加权选择 |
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
