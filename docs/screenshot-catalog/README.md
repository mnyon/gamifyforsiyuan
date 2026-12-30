# 功能截图目录

插件市场封面使用仓库根目录的 [preview.png](../../preview.png)，展示咖啡屋夜景和捧杯试览姿势。公开截图使用当前插件界面、虚构账户和演示笔记。

| 截图                                             | 内容                               |
| ------------------------------------------------ | ---------------------------------- |
| [续写委托](../../images/guild-commission.png)    | 思源笔记和侧栏中的 24 / 40 字进度  |
| [委托完成记录](../../images/guild-completed.png) | 本地写作委托的完成记录和协会印记   |
| [金币到账](../../images/habitica-reward.png)     | 连接后，一笔演示编辑奖励的金币反馈 |
| [旅人商店](../../images/gear-shop.png)           | 本影兜帽和金币标价                 |
| [冒险背包](../../images/gear-backpack.png)       | 已装备的本影兜帽及物品详情         |
| [魔法宝箱](../../images/magic-chest.png)         | 宝箱揭晓水晶新月法杖               |
| [角色与技能](../../images/companion-skills.png)  | 角色面板和职业技能                 |
| [笔记地图](../../images/note-map.png)            | 地形、聚落、区域索引和地图邀约     |
| [羊皮纸地图册](../../images/parchment-atlas.png) | 大陆总览与世界志                   |
| [咖啡屋](../../images/reading-cafe.png)          | 全景和默认立绘                     |
| [窗边手记](../../images/cafe-journal.png)        | 绿线、联想依据与手记               |
| [阅读路线](../../images/guided-reading.png)      | 从港口出发的四站路线               |
| [技能与试衣](../../images/adventure-preview.png) | 技能法力预估和整套试穿             |

## 更新截图

先构建演示包，再用本机 Chromium 浏览器运行验证。Chrome 为默认，可用环境变量 `GAMIFY_BROWSER_CHANNEL=msedge` 切换到 Edge。

```sh
npm run build
npm run build:test
npm run verify:adventure -- --screenshots
npm run verify:map
node --import tsx tools/marketplace-gallery.ts
npm run build
```

冒险验证加 `--screenshots` 会写入前七张图。地图和冒险验证还会输出虚构场景到 `dist/dev/`。两项验证结束后再运行图集工具，生成夜景封面、两张对照图并复制地图、路线、世界志和咖啡屋全景。封面隐藏了场景按钮，并使用全景中可选的捧杯姿势。确认缩略图标题清晰，检查两份 README 的相对路径后重新构建安装包。

公开截图变更时同步更新中英文 README 和本目录，并删除已完成引用迁移的旧展示图。[历史截图记录](archive/README.md)列出先前移除的效果图。旧版效果演示可运行 `node --import tsx tools/render-showcases.ts` 在 `dist/dev/showcases/` 本地生成。
