# 功能截图目录

插件市场封面使用仓库根目录的 [preview.png](../../preview.png)，展示正在进行的续写委托。公开截图使用当前插件界面、虚构账户和演示笔记。

| 截图 | 内容 |
| --- | --- |
| [续写委托](../../images/guild-commission.png) | 思源笔记和侧栏中的 24 / 40 字进度 |
| [委托完成记录](../../images/guild-completed.png) | 本地写作委托的完成记录和协会印记 |
| [金币到账](../../images/habitica-reward.png) | 连接后，一笔演示编辑奖励的金币反馈 |
| [旅人商店](../../images/gear-shop.png) | 本影兜帽和金币标价 |
| [冒险背包](../../images/gear-backpack.png) | 已装备的本影兜帽及物品详情 |
| [魔法宝箱](../../images/magic-chest.png) | 宝箱揭晓水晶新月法杖 |
| [角色与技能](../../images/companion-skills.png) | 角色面板和职业技能 |
| [笔记地图](../../images/note-map.png) | 地形、聚落、区域切换和阅读路线入口 |
| [羊皮纸地图册](../../images/parchment-atlas.png) | 大陆总览与世界志 |
| [咖啡屋](../../images/reading-cafe.png) | 少女咖啡屋的回声流 |

## 更新截图

先构建演示包，再用本机 Chromium 浏览器运行验证。Chrome 为默认，可用环境变量 `GAMIFY_BROWSER_CHANNEL=msedge` 切换到 Edge。

```sh
npm run build
npm run build:test
npm run verify:adventure -- --screenshots
npm run verify:map
```

冒险验证的 `--screenshots` 选项会更新封面，以及上表从续写委托到角色与技能的截图。检查封面在缩略尺寸下是否能看清进度，并确认商店和背包展示同一件已购买的装备。地图验证输出到 `dist/dev/`，可将 `story-map-reading-fullscreen.png`、`atlas-overview.png` 和 `story-cafe-reading-echo.png` 分别复制到 `images/note-map.png`、`images/parchment-atlas.png` 和 `images/reading-cafe.png`。对照成图后再提交。

公开截图变更时同步更新中英文 README 和本目录，并删除已完成引用迁移的旧展示图。[历史截图记录](archive/README.md)列出先前移除的效果图。旧版效果演示可运行 `node --import tsx tools/render-showcases.ts` 在 `dist/dev/showcases/` 本地生成。
