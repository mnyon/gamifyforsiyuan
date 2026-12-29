# 领域术语表

| 术语 | 含义 |
| --- | --- |
| SiYuan | 思源笔记，本插件运行的宿主应用。 |
| Habitica | 外部游戏服务，提供角色、奖励、商店、技能和习惯。 |
| Habitica score | 对 Habitica 专用习惯的一次正向打分。 |
| alias | 专用 Habitica 习惯的稳定别名，按思源安装范围生成。 |
| Todo | 思源任务列表项；本插件读取未完成/完成转换。 |
| Activity | 编辑活动，包括新增、删除、维护和每日额度。 |
| activity flow | 由编辑活动、确认完成的 Todo、历史基线和长期活跃天数推导的只读展示信号；驱动主面板的丝带强度、丰富度与暖色高光，不参与奖励结算。 |
| activity ledger | 每台设备一份日汇总分片，读取时合并为跨设备活跃历史；只用于展示，不承载奖励状态。 |
| Maintenance | 对旧块的再次编辑奖励，计入编辑活动。 |
| reward receipt | 奖励持久化收据，用于防止重复打分和跨日核对。 |
| reward queue | 待发送奖励及其 `queued` / `sending` / `sent` / `uncertain` 状态。 |
| timed bonus | 任务完成后限时生效的额外打分额度。 |
| Guild / 冒险家协会 | 可连续抽取的三选一任务委托面板；完成当前委托后可立即抽取下一轮。 |
| 协会印记 | 首次完成某类协会委托后在工作空间永久保留的记录。 |
| guild round | 当日候选、已跳过卡片和重抽状态。 |
| offer | 一张可领取的委托卡。 |
| task run | 已领取并正在推进的任务实例。 |
| objective | 任务验收目标，如完成 Todo、编辑块或净字数变化。 |
| ReadingItem | 咖啡馆或地图角色指向的一篇阅读邀约；没有目标、完成状态或 Habitica 奖励。 |
| ReadingWindow | 当前设备最近浏览页面的有界窗口，只保存页面 ID、时间和打开/编辑次数。 |
| cafe presence | 咖啡馆当前时段的角色与 ReadingItem；选中推荐后冻结，强情感触发可覆盖一次。 |
| map presence | 地图角色当前的冻结阅读项、消耗时间和冷却状态。 |
| emotional interrupt | 当前时段出现 3 个不同强情感页面后，下一次打开咖啡馆强制少女出现的规则。 |
| reading cooldown | 地图 Item 被打开后，角色在 2 小时或 5 个不同页面后重新出现的等待期。 |
| uncertain | 远端写操作结果未知，必须人工核对，不能自动重试。 |
| Companion | 角色、商店、背包、技能和宝箱相关功能。 |
| action journal | 本机操作标记，用于恢复结果未知的购买、施法或装备。 |
| NoteAtlas | 从思源采集的笔记本、页面、引用、标签和附件元数据。 |
| WorldSemantics | 将 NoteAtlas 投影为区域、聚落、道路和地标的稳定语义模型。 |
| WorldSeed | 工作空间持久化的地图地形种子；笔记变化不会重掷，只有首次生成或删除种子文件时重建。 |
| settlement | 地图上的城市或城镇，通常对应一篇笔记。 |
| route | 笔记引用或父子关系投影出的地图道路。 |
| landmark | 标签或附件投影出的地图地标。 |
| landform | 由连续高地或主要河流提取、由配置命名的山脉 / 河流实体。 |
| ChronicleFacts | 从完成后的地图投影出的稳定叙事事实，不含配置文本或笔记正文。 |
| WorldChronicle | 由 ChronicleFacts 与 `defaultChronicle.json` 确定性生成的世界志摘要和正文。 |
| atlas editor | 开发命令 `npm run chronicle:editor` 启动的本地世界志素材编辑器。 |
| world snapshot | 可导入/导出的地图生成快照，含种子、语义和选项。 |
| 世界地图 | 主面板场景左下角的地图入口。下方的世界志提供图册和区域附记。 |
