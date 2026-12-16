# Third-party services and artwork

Habitica character images are loaded on demand from Habitica's official asset host. They are not bundled or relicensed by this project. Habitica artwork is credited to Habitica and its contributors and is subject to its own licensing terms. See https://github.com/HabitRPG/habitica/blob/develop/LICENSE for current terms.

The avatar layer order follows the public Habitica avatar component. This project is an independent integration and is not affiliated with Habitica.

The plugin icon and in-app gryphon mark come from Habitica's official press kit and source repository: [Icon.png](https://github.com/HabitRPG/habitica/blob/develop/website/client/public/static/presskit/Logo/Icon.png) and [gryphon.svg](https://github.com/HabitRPG/habitica/blob/develop/website/client/src/assets/svg/gryphon.svg). These marks belong to Habitica; using them identifies this integration and does not imply endorsement. README showcase images include Habitica character artwork with fictional demonstration data; that artwork remains subject to Habitica's own terms.

Completion sounds are synthesized locally using Web Audio; the background, stars, and particles are original CSS and SVG graphics.

Habitica-designed artwork is licensed by its creators under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). This covers the bundled gryphon files (`icon.png`, `icon.svg`, and the SVG embedded in `src/presentation/icon.ts`), plus Habitica artwork in `preview.png` and `images/*.png`. The showcase compositions containing that artwork are also provided under CC BY-NC-SA 3.0: credit Habitica and contributors for their artwork and Gamify for SiYuan contributors for the compositions, use them noncommercially, and share adaptations under the same license. The SVG's color inherits the surrounding interface; the PNG icon is unmodified. See `LICENSE-HABITICA.txt` for the upstream notice and full license. The MIT license applies to this project's original code, not to these third-party assets. No Habitica application code is copied into this plugin.

The bundled market backdrop and cropped merchant Alex are from Habitica's normal market artwork:
- https://github.com/HabitRPG/habitica/blob/develop/website/client/public/static/npc/normal/market_background.png
- https://github.com/HabitRPG/habitica/blob/develop/website/client/public/static/npc/normal/market_banner_npc.png
Only transparent padding is removed from the merchant image. These assets and the official item/skill descriptions in the minimal UI fixture are credited to Habitica and contributors under CC BY-NC-SA 3.0. The companion, backpack and market screenshots (`images/01-companion.png`, `images/06-backpack.png` and `images/07-market.png`) use the same licensed artwork and fictional account data. The backpack illustration, frames and animation are original plugin graphics. Runtime character, skill and inventory sprites continue to load from Habitica's official asset host and use normal browser caching.

The procedural map generator in `src/features/world/` is derived from the TypeScript FancyWorld / `fantasy-map-generator-ts` project, itself a TypeScript rewrite of rlguy/FantasyMapGenerator. That code is distributed under the zlib license; the retained notice is in `docs/world/LICENSE.md`. The bundled GeoNames city dataset and font metrics from that project are **not** shipped: settlement names and font metrics are generated in memory at runtime. The PNG renderer (`@resvg/resvg-js`) and the CLI are also not bundled.

`delaunator` (ISC) and its dependency `robust-predicates` (Unlicense) are declared as npm dependencies and bundled into the plugin at build time. The installed plugin does not require `node_modules` at runtime. The full upstream notices are shipped as `licenses/delaunator.txt` and `licenses/robust-predicates.txt` in the installation package. Upstreams: https://github.com/mapbox/delaunator and https://github.com/mikolalysenko/robust-predicates.

The pine symbol in the world map is extracted from the **Kenney Cartography Pack** (https://kenney.nl/assets/cartography-pack), created and distributed by Kenney (www.kenney.nl). The pack is released under Creative Commons Zero (CC0 1.0): https://creativecommons.org/publicdomain/zero/1.0/. The embedded pine path uses a viewBox tightened to the icon bounds. Attribution is provided here for clarity.
