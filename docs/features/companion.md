# Companion：角色、商店、背包、技能与宝箱

## 1. 入口

- 主面板：`src/presentation/GamifyView.ts`
- 冒险面板壳层：`src/features/companion/presentation/AdventureView.ts`
- 子面板：`SkillPanel.ts`、`ShopPanel.ts`、`BagPanel.ts`、`ChestOverlay.ts`
- 金币外观：`src/presentation/coin-skins/CoinSkinSettings.ts`、`CoinSkinPreferences.ts`
- 插件协调：`src/plugin/adventureFlow.ts`

## 2. 数据流

1. 面板发出购买、施放或装备动作。
2. `AdventureFlow.adventureAction()` 检查连接、忙碌状态和操作暂停标记。
3. `executeAction()` 通过 `HabiticaCompanionGateway` 读取最新账户快照，重新检查余额、等级、法力、持有和装备资格。
4. 动作前写入 `LocalActionJournal` 标记；成功后清理标记并刷新账户或商店快照。
5. 页面通过 `projections.ts` 将服务器数据映射为角色、技能、商品和背包视图。

背包的穿戴和卸下确认窗会用当前角色预览战斗装备。只有确认才会提交装备操作。启用装扮套装时，主面板继续显示装扮外观。

## 3. 状态

- `user`、`content`、`shops`：插件内存中的展示快照，不是权威数据。
- `adventureBusy`：防止购买、施法、装备和核对并发。
- `adventureUncertain`：动作结果未知时的暂停状态。
- `LocalActionJournal`：按工作空间和账号记录未完成动作，用于跨刷新恢复暂停。
- 金币外观：工作空间 `appearance.json` 为跨设备来源，本机 `localStorage` 为启动缓存；两者按 `updatedAt` 选择较新的一项。

## 4. 约束

- 购买、施法、装备必须先读新账户快照，不能只相信界面缓存。
- 结果不确定时不要自动重试；先到 Habitica 核对，再解除暂停。
- 账户或客户端实例已变化时，旧动作不得写回当前视图。
- 商店成功购买后立即失效缓存；刷新失败不能把已成功购买改报为失败。
- 金币外观写共享文件失败时保留本机较新选择，不能把它改回默认金币。

## 5. 测试

- `tests/companion.test.ts`
- `tests/companion-actions.test.ts`
- `tests/habitica-boundary.test.ts`
- `tests/adventure-flow.test.ts`
