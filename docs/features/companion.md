# Companion：角色、商店、背包、技能与宝箱

## 1. 入口

- 主面板：`src/presentation/GamifyView.ts`
- 冒险面板壳层：`src/features/companion/presentation/AdventureView.ts`
- 子面板：`SkillPanel.ts`、`ShopPanel.ts`、`BagPanel.ts`、`ChestOverlay.ts`
- 金币外观：`src/presentation/coin-skins/CoinSkinSettings.ts`、`CoinSkinPreferences.ts`
- 插件协调：`src/plugin/adventureFlow.ts`

### 主面板

- [冒险者档案](../../src/presentation/PlayerProfile.ts)把职业徽章、昵称和等级放在一起。昵称过长时点按昵称或聚焦后按 Enter 查看全名，再按 Esc 收起。协会和商店并列，空间不足时上下排列。无论是否连接 Habitica，都能从主面板的暖窗招牌进入咖啡屋。
- 点按「今日活跃」或用键盘聚焦后按 Enter 展开，查看新增、删除字数和已确认的待办完成数。在该行按 Esc 收起。统计和波形同时刷新，沿用[活动记录](progress.md)的统计口径。
- [经验和法力条](../../src/features/companion/presentation/ResourceMeters.ts)按五等分显示，刻度只用于估读。升级差额向上取整。法力上限未知时显示「—」，不沿用上次上限。
- `npm run verify:adventure` 使用虚构账户检查键盘、触屏、明暗主题和资源上限变化，截图保存在 `dist/dev/dashboard-*.png`。

### 山丘小镇

主面板用[山丘小镇](../../src/presentation/HillTown.ts)和[本地天空](../../src/presentation/sky.ts)呈现晨光、白昼、晚霞与夜色。昼夜采用设备时间，天气由工作空间标识和本地日期计算，不请求位置或天气服务。不同设备的工作空间路径可能不同。角色与坐骑共用一片空地，地图卷轴与旅行箱仍可点按。减少动态效果时关闭雨丝和浮云动画。

### 职业技能

- 四个职业共享技能栏布局，各自使用不同的色彩和纹理。点按技能查看目标、说明、当前法力与预计余额。任务或成员定向技能可查阅限制，不能提交。
- 再点同一技能或按 Esc 收起。点击施放后仍需在确认框确认。刷新账户时更新余额和施放资格，切换职业时清除选择。
- 浏览器验证覆盖四职业、窄屏、键盘、法力不足和确认前零写入。运行命令见上方主面板小节。

### 浏览背包和商店

- 搜索支持名称和物品标识，忽略英文大小写、全半角差异及首尾空格。只搜索当前背包分类或已展示的商店商品，输入内容不发送到 Habitica。
- 背包用方向键移动选择，Home 和 End 跳到首尾。Tab 可直接离开物品格。
- 商店的「仅看可购」按当前账户快照和商品限制筛选。提交购买时仍会重新校验。
- 搜索框内按 Esc 清空输入，再按一次返回角色。确认窗打开时，Esc 先处理确认窗。
- 在仓库根目录运行 `npm run build` 后运行 `npm run verify:adventure`，用虚构账户检查桌面和移动端。

### 试衣间

- 进入背包后点「试衣间」，或在装备详情点「试穿」。点装备切换穿卸，切换战斗和装扮时分别保留临时搭配。离开试衣间即放弃未保存的试穿。预览隐藏坐骑和宠物，便于比较。
- 基础变化仅使用目录里有可靠数值的装备属性，不计职业加成和限时效果。缺失值显示「—」。外观装扮不改变战斗属性，不自动改动 Habitica 的装扮显示开关。
- 「我的搭配」按工作空间、账号和装备类型在本机保存名称和装备键。载入只改变预览；失去所有权、目录不完整或装备已变化时停止应用，不自动购买。
- 确认前展示所有变动，先卸下冲突装备，再逐件提交。每项都核对最新快照与操作记录。已生效的操作不回滚。结果不确定或回读不一致时保留暂停标记，核对前不自动重试。
- [搭配测试](../../tests/outfit.test.ts)验证双手冲突、账号隔离与中断。浏览器验证同时覆盖保存、恢复、取消和装扮提交。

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
