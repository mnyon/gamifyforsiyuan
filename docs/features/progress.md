# Progress：Todo、编辑进度与奖励结算

## 1. 入口

- 领域规则：`src/features/progress/domain/TodoProgress.ts`、`ActivityProgress.ts`
- 活动丝绸信号：`src/features/progress/domain/ActivityFlow.ts`
- 编辑监听：`src/features/progress/presentation/EditTracker.ts`
- 持久化：`src/features/progress/application/persistence.ts`
- 奖励用例：`settleRewards.ts`、`reconcileRewards.ts`
- 插件协调：`src/plugin/progressFlow.ts`、`src/plugin/rewardFlow.ts`

## 2. 数据流

1. `EditTracker` 产生可信编辑事件，`ProgressFlow.recordEdits()` 推进编辑和维护进度。
2. `ProgressFlow.scan()` 通过思源适配器分页读取 Todo，交给 `TodoProgress.observe()`。
3. 编辑与 Todo 变化可能同时推进冒险家协会任务，再写回同一份进度快照。
4. 进度先持久化，再进入奖励队列。
5. `RewardFlow.flushRewards()` 结算队列；`resolveRewards()` 处理不确定状态和历史证据。
6. `ProgressWriter` 按调用时快照顺序写入，失败后停止后续排队写入。

## 3. 状态

- `progress.json`：version 1，保存目标、Todo、编辑额度、奖励队列、收据和任务状态。
- `progress.backup.json`：每次替换主文件前写入同一份已校验快照。启动时如果读到主文件缺失或主备校验值不同，会短暂重读两份文件，给另一端完成同一次保存的时间。启动只接受通过校验的状态；若不一致持续存在，或检测到文件损坏，启动会暂停浏览、奖励和 Habitica 连接，通过恢复面板让用户显式选择仍可用的主文件或备份。
- 恢复前先把两份原始文本写入 `progress.recovery-<timestamp>-<token>.json` 并读回校验，再重建主文件和备份。归档失败时原文件不会被覆盖；重建失败后仍可从归档查看原始副本。两份都不可用时仍按失败关闭处理并保留 `GM-WRITER-PROGRESS-SCHEMA`。
- 局域网 HTTP 可以生成奖励标识。浏览器未提供 Web Locks 时，插件按单窗口运行。
- 从备份恢复时，`sending` 奖励会改为 `uncertain`，`queued` 保持不变；不会自动重试可能已到达 Habitica 的写请求。恢复成功后继续初始化并执行 Habitica 连接流程。
- 思源 `onDataChanged` 只表示插件私有存储可能发生变化。插件会等待本地写入结束后重新读取主文件与备份，并与已观察的校验值比较；本机写入、活动账本、外观或审计文件变化不会暂停奖励，只有进度内容确实变化或需要恢复时才记录 `external-change`。
- 本地协会轮次保存 `local: true`，任务实例保存 `accountId: null` 和空奖励列表。完成记录写入同一份快照与近期委托记录。Habitica 轮次仍校验任务所属账号及已登记奖励，连接新账号不会改变已有本地轮次的归属。
- 奖励状态：`queued` → `sending` → `sent` / `uncertain`。
- 协会从已确认保存的 `guildHistory` 展示最近 12 条完成记录。新记录包含 `completedAt`，没有该字段的旧记录仍可按类型查看。
- 协会委托完成后首次显示详情时播放彩带反馈，随后收起完成卡并开放下一轮抽取；同一天可以反复完成并继续抽取，跨日的旧完成卡也不会遮挡新一轮。
- `storageFailed`：持久化失败后暂停自动奖励，避免继续制造不可核对的变化。
- 同一个工作空间只保留一端写入进度。Web Locks 的协调范围是同一浏览器配置和来源。不同浏览器配置或设备同时打开时，检测到外部进度更新的一端会暂停自动奖励。恢复该端前，先完成已开启的思源同步，关闭其他打开此工作空间的思源窗口，再重新打开当前工作空间。
- 主面板用活动丝绸带表达当天相对历史基线的强度与长期活跃沉积，不再显示生命值条。信号只读现有进度，按小时刷新，不改变奖励规则。

## 4. 约束

- 发奖前必须先保存 `sending` 状态和计数收据；保存失败不得请求 Habitica。
- 超时或结果未知时保留 `uncertain`，不自动重试。
- 同一事件重放时只能累计一次。
- 视觉反馈失败不能把已成功结算的奖励改回 queued。
- 不使用当前时间、本地化排序或未稳定数据参与确定性输出。

## 5. 测试

- `tests/activity.test.ts`
- `tests/activity-flow.test.ts`
- `tests/activity-ledger.test.ts`
- `tests/activity-ledger-adapter.test.ts`
- `tests/activity-ledger-flow.test.ts`
- `tests/flow-profile.test.ts`
- `tests/engine.test.ts`
- `tests/rewards.test.ts`
- `tests/persistence.test.ts`
- `tests/reward-audit.test.ts`
- `tests/task-reward-queue.test.ts`
- `tests/reward-flow.test.ts`
- `tests/plugin-lifecycle.test.ts`
- `tests/plugin-local-guild.test.ts`
- `tests/plugin-test-mode.test.ts`

## 6. 活动丝绸视觉

- 信号：`src/features/progress/domain/ActivityFlow.ts` 优先读取合并后的 `ActivityLedgerSnapshot`，回退到本机 `progress.activity`，计算当天相对基线的强度、块覆盖带来的丰富度、Todo 完成带来的暖色高光和 90 天内的活跃沉积。
- 渲染：`src/presentation/flow/SilkWaves.ts` 负责生命周期与小时刷新；`FlowRenderer.ts` 只负责 Canvas 绘制。
- 配置：`src/presentation/flow/profiles.ts` 提供 `silk-tide`、`jade-current`、`evening-amber` 三套明暗色板。开发验证可通过 `view.flow.setProfile('jade-current')` 切换，不需要修改渲染代码。
- 约束：不显示数字，不使用即时编辑反馈；卡片隐藏、页面后台或系统减少动态效果时暂停/静止。活动丝绸使用编辑、维护和 Todo 完成量，其中 Todo 完成量增加暖色高光。

## 7. 多设备活动账本

- 纯合并规则：`src/features/progress/domain/ActivityLedger.ts`，按设备归属后按日求和；重复设备副本取最大值，避免重复计数。
- 协议适配：`src/features/progress/adapters/SiYuanActivityLedger.ts` 使用 `/api/file/readDir` 读取 `activity/*.json`，每台设备只写自己的分片。
- 运行时协调：`src/plugin/activityLedgerFlow.ts` 在启动、打开面板和整点刷新，按小时落盘；无法读取目录、目录不存在或分片损坏时保留本机活动快照。
- 分片只保存日期、编辑量、维护量、Todo 完成数和涉及块数，不保存笔记正文、块 ID 或凭据。Todo 在现有 60 秒确认后计入，活动同步失败不会暂停奖励。
- 第一版从现有 `progress.activity.days` 初始化本机分片；`progress.json` 仍然只负责奖励和财务状态。
