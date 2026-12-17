# 功能截图目录

插件市场封面使用仓库根目录的 [preview.png](../../preview.png)。公开截图均使用虚构账户和演示笔记。

| 截图 | 内容 |
| --- | --- |
| [主面板](../../images/01-companion.png) | 角色、职业技能和地图入口 |
| [笔记地图](../../images/note-map.png) | 地形、聚落、区域切换和阅读路线入口 |
| [羊皮纸地图册](../../images/parchment-atlas.png) | 大陆总览与世界志 |
| [咖啡屋](../../images/reading-cafe.png) | 角色邀请你回读一篇笔记 |
| [冒险家协会](../../images/09-guild.png) | 三选一委托 |
| [冒险背包](../../images/06-backpack.png) | 分类、装备和物品详情 |
| [旅人商店](../../images/07-market.png) | 商品、价格与购买限制 |

## 更新截图

先构建演示包，再用本机 Chromium 浏览器运行验证。Chrome 为默认，可用环境变量 `GAMIFY_BROWSER_CHANNEL=msedge` 切换到 Edge。

```sh
npm run build
npm run build:test
npm run verify:adventure -- --screenshots
npm run verify:map
```

冒险验证会直接更新封面、主面板、协会、背包和商店。地图验证的输出在 `dist/dev/`，将 `story-map-reading-fullscreen.png`、`atlas-overview.png` 和 `story-cafe-reading.png` 分别复制到 `images/note-map.png`、`images/parchment-atlas.png` 和 `images/reading-cafe.png`。对照成图后再提交。

公开截图变更时同步更新中英文 README 和本目录。[历史截图记录](archive/README.md)保留移除清单。旧版效果演示可运行 `node --import tsx tools/render-showcases.ts` 在 `dist/dev/showcases/` 本地生成。
