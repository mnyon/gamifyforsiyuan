# 日常维护与验收清单

## 开发与提交

- 从主线为独立功能建立短期分支。工程、功能与美术分别提交，保留历史以便定位回归。
- 使用 Node.js 22.15.0 或更高的 22 系列版本。初次安装用 `npm ci`。按[本地验证](development.md#本地验证)选测，业务规则用 `npm run test:unit`，插件接线用 `npm test -- tests/plugin-lifecycle.test.ts`。
- 提交前依次运行 `npm run check` 和 `npm run build`。检查 `git diff --check` 与待提交清单，生成物、依赖和个人素材留在仓库外或忽略目录中。
- 合并前运行 `npm run verify:all`。同一提交在 Linux 和 Windows 的 `check`、`browser` 四个任务全部通过后合并。原画检查在本地执行，浏览器使用虚构数据。
- 每周核对 `npm audit`、`npm outdated` 和未合并分支。工具链升级独立提交，保留锁文件。

## 本轮整合

当前分支集中验收，暂缓新增大型功能。下一版暂定为 **v0.12.0**。验收期间保留 0.11.0 清单版本。合并与发布分开处理。

| 阶段 | 需要留存的证据 |
| --- | --- |
| 合并 | 两个平台的 CI 结果、完整专项记录、[未发布变更](../CHANGELOG.md)与正式包内容核对 |
| 真机验收 | 思源中启动、连接、角色面板、奖励核对与不确定写入暂停。仅在已授权环境使用测试数据 |
| 真机与视觉 | 真库编辑延迟、跨设备连续性与删除同步、移动端输入法、角色姿势及遮挡，状态见[路线图](roadmap.md) |
| 升级与恢复 | 用户草稿、导入包和来访记录在升级后可恢复，未知版本保留原件，断网仍可使用离线能力 |
| 发布 | 验收通过后同步修改三份版本清单，复跑全套验证，核对标签、草稿和安装包，按[发布流程](development.md#发布)执行 |

部署前按[部署说明](development.md#直接部署到思源插件目录)检查目标与清理范围。`--dry-run` 使用已有构建。要部署同一份文件，核对后使用 `--no-build`。

## 拆分计划

用 `npm run check:size` 复查超限清单。规模仅提示，优先处理频繁修改且承担多种职责的文件。每次提取一组行为，保留原入口和回归测试。

| 文件 | 下次修改时优先提取 | 验证 |
| --- | --- | --- |
| `tools/verify-adventure.ts` | 素材拦截与虚构账户准备，再分离技能、商店和委托场景 | `npm run verify:adventure:offline` 与原画专项 |
| `tools/verify-reading-cafe.ts`、`tools/verify-map-open.ts` | 阅读邀约、记忆与通知场景，独立维护模拟 SQL 和地图装配 | `npm run verify:map` |
| `CafeChat.ts` | 来访编排、记忆许可、回应选择 | `npm run test:unit -- tests/cafe-chat.test.ts` |
| `GamifyView.ts`、`src/plugin/main.ts` | 声音与反馈资源生命周期、视图装配和宿主事件绑定 | 插件生命周期测试、活动与冒险面板专项 |
| `Wardrobe.ts`、`NoteAtlasCollector.ts`、`SvgMapDrawingRenderer.ts` | 分别提取试穿投影、采集分页和绘制图层 | 冒险面板与地图专项 |
| `cafe-chat`、`cafe-notice`、`guild-round`、`plugin-lifecycle`、`storage` 测试和 `adventure-fixture.ts` | 按场景拆测试，按数据类型拆虚构样本 | `npm test` |
| `cafeRegularV2.ts` | 像素矩阵单独审阅，后续随部件更新拆分 | `npm run verify:character` |
