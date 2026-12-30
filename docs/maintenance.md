# 日常维护与验收清单

## 开发与提交

- 从主线为独立功能建立短期分支。工程、功能与美术分别提交，保留历史以便定位回归。
- 使用 Node.js 22.15.0 或更高的 22 系列版本。初次安装用 `npm ci`。按[本地验证](development.md#本地验证)选测，业务规则用 `npm run test:unit`，插件接线用 `npm test -- tests/plugin-lifecycle.test.ts`。
- 提交前依次运行 `npm run check` 和 `npm run build`。检查 `git diff --check` 与待提交清单，生成物、依赖和个人素材留在仓库外或忽略目录中。
- 合并前运行 `npm run verify:all`。同一提交在 Linux 和 Windows 的 `check`、`browser` 四个任务全部通过后合并。原画检查在本地执行，浏览器使用虚构数据。
- 每周核对 `npm audit`、`npm outdated` 和未合并分支。工具链升级独立提交，保留锁文件。

## 本轮整合

v0.12.0 已完成工程验收，合并、标签和 Release 分开处理。真实思源工作空间与移动端验收需要可用的思源容器或设备。

| 阶段 | 需要留存的证据 |
| --- | --- |
| 合并 | 两个平台的 CI 结果、完整专项记录、[v0.12.0 变更](../CHANGELOG.md)与正式包内容核对 |
| 真机验收 | 思源中启动、连接、角色面板、奖励核对与不确定写入暂停。仅在已授权环境使用测试数据 |
| 真机与视觉 | 真库编辑延迟、跨设备连续性与删除同步、移动端输入法、角色姿势及遮挡，状态见[路线图](roadmap.md) |
| 升级与恢复 | 用户草稿、导入包和来访记录在升级后可恢复，未知版本保留原件，断网仍可使用离线能力 |
| 发布 | 验收通过后同步修改三份版本清单，复跑全套验证，核对标签、草稿和安装包，按[发布流程](development.md#发布)执行 |

部署前按[部署说明](development.md#直接部署到思源插件目录)检查目标与清理范围。`--dry-run` 使用已有构建。要部署同一份文件，核对后使用 `--no-build`。

## 已拆分的维护入口

- [冒险面板](../tools/verify-adventure.ts)、[地图](../tools/verify-map-open.ts)和[阅读咖啡屋](../tools/verify-reading-cafe.ts)保留验证顺序。对应的同名目录分别维护虚构环境与场景断言。
- [宿主导航](../src/plugin/navigation.ts)负责桌面停靠栏、移动端顶栏和设置入口。[反馈资源](../src/presentation/FeedbackResources.ts)管理视图音频与定时器。
- [来访记忆](../src/features/story/application/CafeVisitMemory.ts)管理阅读摘录和许可，[开场选择](../src/features/story/application/CafeVisitOpening.ts)组织开场内容。`CafeChat.ts` 保留来访流程和记录顺序。
- [生产立绘部件](../src/features/story/application/characters/cafeRegularV2/)按头像、底图、表情和眨眼分别维护。改动后检查 `npm run art:audit`、`npm run verify:character`、`npm run verify:story` 和 `npm run verify:map`。

## 后续拆分计划

用 `npm run check:size` 复查超限清单。规模仅提示。每次提取一组行为，保留原入口和回归测试。

| 文件 | 下次修改时优先提取 | 验证 |
| --- | --- | --- |
| `Wardrobe.ts`、`NoteAtlasCollector.ts`、`SvgMapDrawingRenderer.ts` | 分别提取试穿投影、采集分页和绘制图层 | 冒险面板与地图专项 |
| `cafe-chat`、`cafe-notice`、`guild-round`、`plugin-lifecycle`、`storage` 测试和 `adventure-fixture.ts` | 按场景拆测试，按数据类型拆虚构样本 | `npm test` |
