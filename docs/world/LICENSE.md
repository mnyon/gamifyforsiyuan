# 上游许可声明

插件内的程序化地图生成器 `src/features/world/` 派生自 FancyWorld / `fantasy-map-generator-ts`，而后者是 rlguy/FantasyMapGenerator 的 TypeScript 重写。相关算法代码沿用上游的 zlib 许可：

```text
Copyright (c) 2016 Ryan L. Guy

This software is provided 'as-is', without any express or implied
warranty. In no event will the authors be held liable for any damages
arising from the use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software
   in a product, an acknowledgement in the product documentation would be
   appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.
```

## 本插件的改动

- 算法文件已按 Entity 命名重组，import 路径已重定向。
- 上游 CLI、Node 文件 I/O、PNG 渲染器（`resvg`）没有迁移。
- GeoNames `countrycities.json` 与 `fontdata.json` 没有打包；聚落名和字体度量在运行时由内存适配器生成。
- `delaunator` 与 `robust-predicates` 预打包在 `src/features/world/domain/DelaunatorBundle.ts`，为 MIT 许可，见 `THIRD-PARTY-NOTICES.md`。

上游 `dev/FancyWorld/LICENSE.md` 还列有 jsoncons、argtable3 与 GeoNames 数据的条款。这些组件和数据未随插件分发；若以后重新引入地名数据，需要恢复 GeoNames CC BY 3.0 署名。完整第三方清单以仓库根目录 `THIRD-PARTY-NOTICES.md` 为准。
