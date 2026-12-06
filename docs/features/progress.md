# Progress：Todo、编辑进度与奖励结算

## 1. 入口

- 领域规则：`src/features/progress/domain/TodoProgress.ts`、`ActivityProgress.ts`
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
- 奖励状态：`queued` → `sending` → `sent` / `uncertain`。
- `storageFailed`：持久化失败后暂停自动奖励，避免继续制造不可核对的变化。
- 单写窗口：Web Locks 可用时只有一个窗口持有写权限。

## 4. 约束

- 发奖前必须先保存 `sending` 状态和计数收据；保存失败不得请求 Habitica。
- 超时或结果未知时保留 `uncertain`，不自动重试。
- 同一事件重放时只能累计一次。
- 视觉反馈失败不能把已成功结算的奖励改回 queued。
- 不使用当前时间、本地化排序或未稳定数据参与确定性输出。

## 5. 测试

- `tests/activity.test.ts`
- `tests/engine.test.ts`
- `tests/rewards.test.ts`
- `tests/persistence.test.ts`
- `tests/reward-audit.test.ts`
- `tests/task-reward-queue.test.ts`
- `tests/reward-flow.test.ts`
- `tests/plugin-lifecycle.test.ts`
- `tests/plugin-test-mode.test.ts`
