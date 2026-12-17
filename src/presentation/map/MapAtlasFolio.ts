import type { WorldRect } from '../../features/world/domain/SpatialPrimitives.js';
import type { ChronicleRegionFact } from '../../features/world/application/chronicle/ChronicleFacts.js';
import type { RegionalNote } from '../../features/world/application/semantics/RegionalNotes.js';
import type { SemanticRegion } from '../../features/world/application/semantics/WorldSemantics.js';
import { ApproxFontMetricsRepository } from '../../features/world/adapters/labels/ApproxFontMetricsRepository.js';
import folioStyles from './atlas-folio.css';

export interface AtlasFolio {
  title: string;
  svg: string;
  heading?: string;
  summary?: string;
  paragraphs?: readonly string[];
  notes?: readonly Pick<RegionalNote, 'title' | 'directory'>[];
}

const TERRAIN = {
  mountain: '山地',
  forest: '林地',
  water: '水域',
  farm: '田野',
  plain: '平原',
};

export function regionFolio(
  region: SemanticRegion,
  svg: string,
  frame: WorldRect,
  notes: readonly RegionalNote[],
  fact?: ChronicleRegionFact,
): AtlasFolio {
  const terrain = fact?.terrain ?? region.texture?.kind;
  return {
    title: region.name,
    svg: cropAtlasMap(svg, frame),
    heading: '区域附记',
    summary: [`${region.pageCount} 篇笔记`, terrain && TERRAIN[terrain], ...region.dominantTags]
      .filter((part, index, parts) => part && parts.indexOf(part) === index)
      .join(' · '),
    notes,
  };
}

function cropAtlasMap(svg: string, frame: WorldRect): string {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const width = Number(root.getAttribute('width'));
  const height = Number(root.getAttribute('data-map-height'));
  if (root.localName !== 'svg' || !(width > 0 && height > 0)) {
    throw new Error('Missing regional atlas dimensions');
  }
  const horizontal = paddedAxis(frame.minx, frame.maxx, width);
  const vertical = paddedAxis(frame.miny, frame.maxy, height);
  removeClippedLabels(root, horizontal, vertical);
  root.querySelectorAll('.map-legend-divider, .map-legend-sheet').forEach((node) => node.remove());
  root.setAttribute(
    'viewBox',
    [horizontal.start, vertical.start, horizontal.size, vertical.size].join(' '),
  );
  root.setAttribute('width', String(horizontal.size));
  root.setAttribute('height', String(vertical.size));
  return new XMLSerializer().serializeToString(root);
}

function paddedAxis(min: number, max: number, extent: number) {
  const padding = Math.max(0.035, (max - min) * 0.08);
  const start = Math.max(0, Math.floor((min - padding) * extent));
  const end = Math.min(extent, Math.ceil((max + padding) * extent));
  return { start, size: end - start };
}

/** The regional frame already includes its own labels. Omit cut-off names from neighbouring areas. */
function removeClippedLabels(
  root: Element,
  horizontal: ReturnType<typeof paddedAxis>,
  vertical: ReturnType<typeof paddedAxis>,
): void {
  const fonts = new ApproxFontMetricsRepository();
  for (const label of root.querySelectorAll('text.map-label')) {
    const x = Number(label.getAttribute('x'));
    const size = Number(label.getAttribute('font-size'));
    const tracking = Number(label.getAttribute('letter-spacing'));
    const halo = Number(label.getAttribute('stroke-width')) / 2;
    const face = fonts.face(undefined, size);
    const spans = Array.from(label.querySelectorAll('tspan'));
    const clipped = (spans.length ? spans : [label]).some((line) => {
      const text = line.textContent ?? '';
      const y = Number(line.getAttribute('y'));
      const { width, ascent, descent } = face.layout(text);
      const halfWidth = (width + Array.from(text).length * tracking) / 2 + halo;
      return (
        x - halfWidth < horizontal.start ||
        x + halfWidth > horizontal.start + horizontal.size ||
        y - ascent - halo < vertical.start ||
        y + descent + halo > vertical.start + vertical.size
      );
    });
    if (clipped) {
      const leader = label.previousElementSibling;
      if (leader?.classList.contains('map-label-leader')) leader.remove();
      label.remove();
    }
  }
}

/** Build the same spread for the modal and the standalone atlas. */
export function renderAtlasFolio(folio: AtlasFolio, imageUrl: string): HTMLElement {
  const article = element('article');
  article.className = 'map-atlas-folio';
  const heading = element('h2', folio.title);
  heading.className = 'map-atlas-folio-title';
  article.append(heading);
  const spread = element('div');
  spread.className = 'map-atlas-spread';
  const figure = element('figure');
  const image = element('img');
  image.src = imageUrl;
  image.alt = `${folio.title}地图`;
  figure.append(image);
  spread.append(figure);
  if (folio.heading) {
    const text = element('section');
    text.append(element('h3', folio.heading));
    if (folio.summary) {
      const summary = element('p', folio.summary);
      summary.className = 'map-atlas-summary';
      text.append(summary);
    }
    for (const paragraph of folio.paragraphs ?? []) text.append(element('p', paragraph));
    if (folio.notes?.length) {
      const list = element('ul');
      for (const { title, directory } of folio.notes) {
        const item = element('li', title);
        if (directory) item.append(element('small', directory));
        list.append(item);
      }
      text.append(element('h4', '次级聚落'), list);
    }
    spread.append(text);
  }
  article.append(spread);
  return article;
}

export function createAtlasFile(
  title: string,
  folios: readonly AtlasFolio[],
  clouds: boolean,
): Blob {
  const main = element('main');
  main.className = 'atlas-document';
  if (clouds) main.dataset.clouds = '';
  main.append(element('h1', title));
  const nav = element('nav');
  nav.setAttribute('aria-label', '地图册目录');
  const contents = element('ol');
  nav.append(element('h2', '目录'), contents);
  main.append(nav);
  folios.forEach((folio, index) => {
    const id = `atlas-page-${index + 1}`;
    const entry = element('li');
    const link = element('a', folio.title);
    link.href = `#${id}`;
    entry.append(link);
    contents.append(entry);
    const article = renderAtlasFolio(
      folio,
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(folio.svg)}`,
    );
    article.id = id;
    main.append(article);
  });
  return new Blob(
    [
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
${element('title', title).outerHTML}<style>${folioStyles}</style>
</head><body>${main.outerHTML}</body></html>`,
    ],
    { type: 'text/html;charset=utf-8' },
  );
}

function element<K extends keyof HTMLElementTagNameMap>(
  name: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(name);
  if (text !== undefined) node.textContent = text;
  return node;
}
