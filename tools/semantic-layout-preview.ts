import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NoteAtlas, NoteLink, NotePage } from '../src/features/world/domain/NoteAtlas.js';
import {
  DeterministicSemanticLayoutPlanner,
  buildSemanticWorldGraph,
  buildSemanticTerrainConstraints,
  toWorldMapCommand,
  type SemanticLayout,
  type SemanticWorldGraph,
} from '../src/features/world/index.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const id = (value: number) => '20260101000000-' + value.toString(36).padStart(7, '0');
const TITLES = [
  '港口',
  '档案馆',
  '市场',
  '灯塔',
  '森林营地',
  '农田',
  '书库',
  '山道',
  '旧码头',
  '工坊',
  '议事厅',
  '旅店',
  '温室',
  '观星台',
  '桥头',
];
const TAGS = ['港口', '图书', '市场', '水', '森林', '农田', '山地'];

function sampleAtlas(): NoteAtlas {
  const notebooks = [
    { id: id(1), name: '工作' },
    { id: id(2), name: '项目' },
    { id: id(3), name: '研究' },
    { id: id(4), name: '日记' },
  ];
  const pages: NotePage[] = [];
  for (let index = 0; index < 30; index++) {
    const notebook = notebooks[index % notebooks.length];
    const title = TITLES[index % TITLES.length] + ' ' + (index + 1);
    pages.push({
      id: id(10 + index),
      notebookId: notebook.id,
      title,
      characters: 180 + index * 37,
      bodyBlocks: 2 + (index % 9),
      tags: [TAGS[index % TAGS.length]],
      created: '20250101000000',
      updated: '2026' + String((index % 9) + 1).padStart(2, '0') + '01000000',
      ...(index > 3 && index % 5 === 0 ? { parentPageId: id(10 + index - 4) } : {}),
    });
  }
  const references: NoteLink[] = [];
  for (let index = 0; index < 6; index++) {
    references.push({
      sourceId: pages[index].id,
      targetId: pages[9 + index].id,
      count: 3,
      directCount: 1,
    });
    references.push({
      sourceId: pages[9 + index].id,
      targetId: pages[index].id,
      count: 2,
    });
  }
  for (let index = 0; index < 4; index++) {
    references.push({
      sourceId: pages[18 + index].id,
      targetId: pages[index].id,
      count: 1,
    });
  }
  return {
    notebooks,
    pages,
    references,
    referenceCount: references.length,
    regionReferences: [
      { sourceNotebookId: id(1), targetNotebookId: id(2), count: 12 },
      { sourceNotebookId: id(2), targetNotebookId: id(1), count: 6 },
      { sourceNotebookId: id(3), targetNotebookId: id(1), count: 4 },
    ],
  };
}

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
  );
}

function semanticLayoutSvg(graph: SemanticWorldGraph, layout: SemanticLayout): string {
  const width = 640;
  const height = 400;
  const x = (value: number) => value * width;
  const y = (value: number) => value * height;
  const radius = (value: number) => value * Math.min(width, height);
  const regionById = new Map(layout.regions.map((region) => [region.regionId, region]));
  const settlementById = new Map(layout.settlements.map((item) => [item.pageId, item]));
  const continentById = new Map(
    layout.continents.map((continent) => [continent.continentId, continent]),
  );
  const regionLines = graph.regionEdges
    .map((edge) => {
      const source = regionById.get(edge.sourceRegionId);
      const target = regionById.get(edge.targetRegionId);
      if (!source || !target) return '';
      const opacity = Math.min(0.65, 0.15 + edge.weight * 0.6);
      return `<line x1="${x(source.x)}" y1="${y(source.y)}" x2="${x(target.x)}" y2="${y(target.y)}" stroke="#8d613d" stroke-width="${0.8 + edge.weight * 2.4}" opacity="${opacity}" stroke-dasharray="5 4" />`;
    })
    .join('');
  const settlementLines = graph.settlementEdges
    .map((edge) => {
      const source = settlementById.get(edge.sourcePageId);
      const target = settlementById.get(edge.targetPageId);
      if (!source || !target) return '';
      return `<line x1="${x(source.x)}" y1="${y(source.y)}" x2="${x(target.x)}" y2="${y(target.y)}" stroke="#2b241c" stroke-width="${edge.kind === 'hierarchy' ? 0.7 : 1}" opacity="${edge.kind === 'hierarchy' ? 0.25 : 0.4}" stroke-dasharray="${edge.kind === 'hierarchy' ? '2 3' : 'none'}" />`;
    })
    .join('');
  const continentShapes = layout.continents
    .map(
      (anchor) =>
        `<circle cx="${x(anchor.x)}" cy="${y(anchor.y)}" r="${radius(anchor.radiusHint)}" fill="#c89356" opacity="0.12" stroke="#8d613d" stroke-width="1.2" stroke-dasharray="6 5" />`,
    )
    .join('');
  const regionShapes = layout.regions
    .map((anchor) => {
      const region = graph.regions.find((item) => item.id === anchor.regionId);
      return `<g><circle cx="${x(anchor.x)}" cy="${y(anchor.y)}" r="${radius(anchor.radiusHint)}" fill="#f4ecd8" fill-opacity="0.8" stroke="#6d4630" stroke-width="1.4" /><text x="${x(anchor.x)}" y="${y(anchor.y) - radius(anchor.radiusHint) - 3}" text-anchor="middle" font-size="9" fill="#6d4630" stroke="#f4ecd8" stroke-width="2" paint-order="stroke" opacity="0.85">${escapeXml(region?.name ?? '')}</text></g>`;
    })
    .join('');
  const settlementShapes = layout.settlements
    .map((anchor, index) => {
      const settlement = graph.settlements.find((item) => item.pageId === anchor.pageId);
      const color = anchor.tier === 'city' ? '#2b241c' : '#8d613d';
      const labelY = y(anchor.y) + (index % 2 === 0 ? -7 : 13);
      return `<g><circle cx="${x(anchor.x)}" cy="${y(anchor.y)}" r="${anchor.tier === 'city' ? 4.5 : 3.2}" fill="${color}" /><text x="${x(anchor.x)}" y="${labelY}" text-anchor="middle" font-size="7.5" fill="#2b241c" stroke="#f4ecd8" stroke-width="2" paint-order="stroke">${escapeXml(settlement?.title ?? '')}</text></g>`;
    })
    .join('');
  const continentLabels = graph.continents
    .map((continent) => {
      const anchor = continentById.get(continent.id);
      if (!anchor) return '';
      return `<text x="${x(anchor.x)}" y="${y(anchor.y) + radius(anchor.radiusHint) + 13}" text-anchor="middle" font-size="10" font-weight="bold" fill="#6d4630">${escapeXml(continent.name)}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="语义优先布局预览">
    <rect width="${width}" height="${height}" fill="#f4ecd8"/>
    <text x="20" y="26" font-size="14" font-weight="bold" fill="#2b241c">Semantics-first · Seed-assisted</text>
    <text x="20" y="43" font-size="9" fill="#6d4630">笔记本 → 区域；亲和度 → 大陆；页面 → 聚落</text>
    ${continentShapes}${regionLines}${settlementLines}${regionShapes}${settlementShapes}${continentLabels}
    <g transform="translate(480 360)" font-size="8" fill="#2b241c">
      <circle cx="0" cy="0" r="4" fill="#2b241c"/><text x="9" y="3">城市</text>
      <circle cx="0" cy="14" r="3" fill="#8d613d"/><text x="9" y="17">城镇</text>
    </g>
  </svg>`;
}

export function buildSemanticPreview(): { html: string; svg: string; graph: SemanticWorldGraph } {
  const atlas = sampleAtlas();
  const command = toWorldMapCommand(atlas, { width: 640, height: 400, seed: 0x5e4a17c });
  const current = createWorldMapGenerator().generate({ ...command, resolution: 0.3 });
  const graph = buildSemanticWorldGraph(atlas);
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph);
  const constraints = buildSemanticTerrainConstraints(graph, layout);
  const semantic = createWorldMapGenerator().generate({
    ...toWorldMapCommand(atlas, { width: 640, height: 400, seed: 0x5e4a17c }),
    layout,
    terrainConstraints: constraints,
    resolution: 0.3,
  });
  const svg = semanticLayoutSvg(graph, layout);
  const rows = graph.continents
    .map((continent) => {
      const regions = continent.regionIds
        .map((regionId) => graph.regions.find((region) => region.id === regionId)?.name ?? regionId)
        .join('、');
      const settlements = graph.settlements.filter(
        (settlement) => settlement.continentId === continent.id,
      ).length;
      return `<tr><td>${escapeXml(continent.name)}</td><td>${escapeXml(regions)}</td><td>${settlements}</td><td>${continent.source}</td></tr>`;
    })
    .join('');
  const html = `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>语义布局预览</title>
<style>
body{margin:0;padding:24px;background:#efe3c8;color:#2b241c;font:13px/1.5 system-ui,sans-serif}
h1{margin:0 0 4px;font-size:20px}.meta{color:#6d4630;margin-bottom:20px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}
.panel{background:#fffaf0;border:1px solid #c89356;border-radius:12px;padding:12px;box-shadow:0 8px 24px #6d463022}
.panel.wide{grid-column:1/-1;justify-self:center;width:100%;max-width:760px}
.panel h2{margin:0 0 8px;font-size:14px}.panel>svg{display:block;width:100%;height:auto;border-radius:8px}
.stats{background:#fffaf0;border:1px solid #c89356;border-radius:12px;padding:12px;margin-top:20px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #e0cba4}
.legend{font-size:11px;color:#6d4630}.swatch{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px}
@media(max-width:900px){.grid{grid-template-columns:1fr}}
</style>
<h1>语义优先布局预览</h1>
<div class="meta">阶段 A1 + 约束地形初版 · 同一份虚构 NoteAtlas 的当前地图与语义布局对照</div>
<div class="grid">
  <section class="panel"><h2>当前 Seed-first 地图</h2>${current.svg}</section>
  <section class="panel"><h2>语义优先布局（锚点 / 大陆 / 引用）</h2>${svg}</section>
  <section class="panel wide"><h2>语义优先地图（约束地形 / 聚落锚点）</h2>${semantic.svg}</section>
</div>
<section class="stats"><h2>大陆统计</h2><table><thead><tr><th>大陆</th><th>区域</th><th>聚落</th><th>来源</th></tr></thead><tbody>${rows}</tbody></table>
<p class="legend"><span class="swatch" style="background:#2b241c"></span>城市　<span class="swatch" style="background:#8d613d"></span>城镇　虚线：区域亲和度 / 聚落引用；digest: ${graph.digest}</p></section>
</html>`;
  return { html, svg, graph };
}

export function writeSemanticPreview(): { htmlPath: string; svgPath: string } {
  const { html, svg } = buildSemanticPreview();
  const directory = path.join(root, 'dist/dev');
  fs.mkdirSync(directory, { recursive: true });
  const htmlPath = path.join(directory, 'semantic-layout.html');
  const svgPath = path.join(directory, 'semantic-layout.svg');
  fs.writeFileSync(htmlPath, html);
  fs.writeFileSync(svgPath, svg);
  return { htmlPath, svgPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = writeSemanticPreview();
  console.log('Semantic layout preview: ' + output.htmlPath);
  console.log('Semantic layout SVG: ' + output.svgPath);
}
