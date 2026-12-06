import { DeterministicRng } from '../../domain/DeterministicRng.js';
import type {
  ChronicleAtom,
  ChronicleBand,
  ChronicleConfig,
  ChronicleCondition,
  ChronicleLandformKind,
  ChronicleSlot,
} from './ChronicleConfig.js';
import type {
  ChronicleFacts,
  ChronicleLandformFact,
  ChronicleLandmarkFact,
  ChronicleRegionFact,
  ChronicleRouteFact,
  ChronicleSettlementFact,
  ChronicleWorldFact,
} from './ChronicleFacts.js';

export interface WorldChronicle {
  version: 1;
  title: string;
  summary: string;
  paragraphs: string[];
}

type NamedLandform = ChronicleLandformFact & { name: string };
type Subject =
  | { scope: 'world'; world: ChronicleWorldFact }
  | { scope: 'region'; region: ChronicleRegionFact }
  | { scope: 'settlement'; settlement: ChronicleSettlementFact }
  | { scope: 'route'; route: ChronicleRouteFact }
  | { scope: 'landform'; landform: NamedLandform }
  | { scope: 'landmark'; landmark: ChronicleLandmarkFact };

const TERRAIN_WORDS: Record<string, string> = {
  mountain: '山影',
  forest: '林地',
  water: '水道',
  farm: '田畴',
};
const MAX_PARAGRAPHS = 3;
const MAX_CHRONICLE_CHARS = 620;

function hash(value: string): number {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return result >>> 0;
}

function bandRank(band: ChronicleBand): number {
  return band === 'low' ? 0 : band === 'mid' ? 1 : 2;
}

function joinChinese(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]}与${items[1]}`;
  return `${items.slice(0, -1).join('、')}与${items.at(-1)}`;
}

function regionLabel(regions: readonly ChronicleRegionFact[]): string {
  const names = regions.map((region) => region.name);
  if (!names.length) return '几片尚未命名的土地';
  if (names.length <= 3) return joinChinese(names);
  return `${joinChinese(names.slice(0, 3))}等 ${names.length} 处`;
}

function anchorName(facts: ChronicleFacts): string {
  return facts.settlements[0]?.name ?? facts.regions[0]?.name ?? facts.world.title;
}

function terrainPhrase(facts: ChronicleFacts): string {
  const words = facts.world.terrains
    .map((terrain) => TERRAIN_WORDS[terrain])
    .filter((word): word is string => Boolean(word));
  if (!words.length) return '地势平缓，地平线一直退到纸页边缘。';
  return `${joinChinese(words)}交错其间。`;
}

function routeLabel(route: ChronicleRouteFact): string {
  if (route.kind === 'hierarchy') return '层级路';
  if (route.weight === 'high') return '旧道';
  return route.weight === 'mid' ? '道路' : '小径';
}

function landformWords(kind: ChronicleLandformKind): string {
  return kind === 'range' ? '山脉' : '河流';
}

function pickFromBank(items: readonly string[], key: string, salt: number): string {
  return items[hash(`${key}|${salt}`) % items.length];
}

function landformNames(
  landforms: readonly ChronicleLandformFact[],
  config: ChronicleConfig,
): Map<string, string> {
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const landform of landforms) {
    const bank = config.nameBanks[landform.kind];
    let name = '';
    for (let salt = 0; salt < 16; salt++) {
      name =
        pickFromBank(bank.prefix, landform.key, salt) +
        pickFromBank(bank.suffix, landform.key, salt + 17);
      if (!used.has(name)) break;
    }
    if (used.has(name)) name += ` ${names.size + 1}`;
    used.add(name);
    names.set(landform.key, name);
  }
  return names;
}

function contextFor(facts: ChronicleFacts, subject: Subject | undefined): Record<string, string> {
  const context: Record<string, string> = {
    world: facts.world.title,
    regions: regionLabel(facts.regions),
    anchor: anchorName(facts),
    terrainPhrase: terrainPhrase(facts),
  };
  if (!subject) return context;
  if (subject.scope === 'region') {
    context.region = subject.region.name;
    context.name = subject.region.name;
    context.terrain = subject.region.terrain;
  } else if (subject.scope === 'settlement') {
    context.name = subject.settlement.name;
    context.region = subject.settlement.regionName;
    context.from = subject.settlement.name;
    context.to = subject.settlement.name;
  } else if (subject.scope === 'route') {
    context.from = subject.route.from;
    context.to = subject.route.to;
    context.route = routeLabel(subject.route);
    context.region = '';
  } else if (subject.scope === 'landform') {
    context.name = subject.landform.name;
    context.from = subject.landform.from;
    context.to = subject.landform.to;
    context.region = subject.landform.regionName;
    context.terrain = landformWords(subject.landform.kind);
  } else if (subject.scope === 'landmark') {
    context.name = subject.landmark.settlementName;
    context.region = subject.landmark.settlementName;
  }
  return context;
}

function fill(template: string, context: Record<string, string>): string | null {
  let failed = false;
  const text = template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_, key: string) => {
    const value = context[key];
    if (!value) {
      failed = true;
      return '';
    }
    return value;
  });
  return failed ? null : text;
}

function pickTemplate(
  templates: readonly string[],
  context: Record<string, string>,
  rng: DeterministicRng,
): string | null {
  const candidates = rng.shuffle([...templates]);
  for (const template of candidates) {
    const value = fill(template, context);
    if (value) return value;
  }
  return null;
}

function subjectTerrain(facts: ChronicleFacts, subject: Subject): string | undefined {
  if (subject.scope === 'region') return subject.region.terrain;
  if (subject.scope === 'settlement') {
    return facts.regions.find((region) => region.name === subject.settlement.regionName)?.terrain;
  }
  return undefined;
}

function matchesCondition(
  condition: ChronicleCondition,
  facts: ChronicleFacts,
  subject: Subject,
): boolean {
  if (condition.roles) {
    const roles =
      subject.scope === 'settlement'
        ? subject.settlement.roles
        : subject.scope === 'region'
          ? subject.region.roles
          : subject.scope === 'landmark'
            ? [subject.landmark.role, subject.landmark.kind]
            : [];
    if (!condition.roles.some((role) => roles.includes(role))) return false;
  }
  if (condition.terrain && subjectTerrain(facts, subject) !== condition.terrain) return false;
  if (
    condition.tier &&
    (subject.scope !== 'settlement' || subject.settlement.tier !== condition.tier)
  )
    return false;
  if (
    condition.age &&
    (subject.scope !== 'settlement' || bandRank(subject.settlement.age) !== bandRank(condition.age))
  )
    return false;
  if (
    condition.activity &&
    (subject.scope !== 'settlement' ||
      bandRank(subject.settlement.activity) !== bandRank(condition.activity))
  )
    return false;
  if (
    condition.references &&
    (subject.scope !== 'settlement' ||
      bandRank(subject.settlement.references) !== bandRank(condition.references))
  )
    return false;
  if (
    condition.routeKind &&
    (subject.scope !== 'route' || subject.route.kind !== condition.routeKind)
  )
    return false;
  if (
    condition.landformKind &&
    (subject.scope !== 'landform' || subject.landform.kind !== condition.landformKind)
  )
    return false;
  return true;
}

function pickAtom(
  slot: ChronicleSlot,
  subjects: readonly Subject[],
  config: ChronicleConfig,
  facts: ChronicleFacts,
  used: Set<string>,
  rng: DeterministicRng,
): { atom: ChronicleAtom; subject: Subject } | undefined {
  const candidates: { atom: ChronicleAtom; subject: Subject; weight: number }[] = [];
  for (const atom of config.atoms) {
    if (atom.slot !== slot || used.has(atom.id)) continue;
    for (const subject of subjects) {
      if (atom.scope !== subject.scope) continue;
      if (atom.when && !matchesCondition(atom.when, facts, subject)) continue;
      candidates.push({ atom, subject, weight: atom.weight });
    }
  }
  if (!candidates.length) return undefined;
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0);
  let roll = rng.next() * total;
  for (const candidate of candidates) {
    roll -= candidate.weight;
    if (roll <= 0) return candidate;
  }
  return candidates.at(-1);
}

function appendAtom(
  base: string,
  slot: ChronicleSlot,
  subjects: readonly Subject[],
  config: ChronicleConfig,
  facts: ChronicleFacts,
  used: Set<string>,
  rng: DeterministicRng,
): string {
  const picked = pickAtom(slot, subjects, config, facts, used, rng);
  if (!picked) return base;
  const atom = fill(picked.atom.text, contextFor(facts, picked.subject));
  if (!atom) return base;
  used.add(picked.atom.id);
  return base + (/[。！？]$/.test(base) ? '' : ' ') + atom;
}

function uniqueSubjects(subjects: readonly Subject[]): Subject[] {
  return [...subjects];
}

/** Render deterministic prose from facts and declarative narrative material. */
export function renderWorldChronicle(
  facts: ChronicleFacts,
  config: ChronicleConfig,
): WorldChronicle {
  const rng = new DeterministicRng(hash(`${facts.world.seed}|${config.locale}`));
  const worldSubject: Subject = { scope: 'world', world: facts.world };
  const regionSubjects: Subject[] = facts.regions.map((region) => ({ scope: 'region', region }));
  const settlementSubjects: Subject[] = facts.settlements.map((settlement) => ({
    scope: 'settlement',
    settlement,
  }));
  const routeSubjects: Subject[] = facts.routes.map((route) => ({ scope: 'route', route }));
  const names = landformNames(facts.landforms, config);
  const landformSubjects: Subject[] = facts.landforms.map((landform) => ({
    scope: 'landform',
    landform: { ...landform, name: names.get(landform.key) ?? landformWords(landform.kind) },
  }));
  const landmarkSubjects: Subject[] = facts.landmarks.map((landmark) => ({
    scope: 'landmark',
    landmark,
  }));
  const used = new Set<string>();
  const usedAnchors = new Set<string>();
  const baseContext = contextFor(facts, undefined);
  const summary =
    pickTemplate(config.templates.summary, baseContext, rng) ??
    `${facts.world.title}由${regionLabel(facts.regions)}组成，${anchorName(facts)}是旅人最先记住的名字。`;
  const paragraphs: string[] = [];

  const overviewBase =
    pickTemplate(config.templates.overview, baseContext, rng) ??
    `${regionLabel(facts.regions)}铺开了${facts.world.title}的轮廓。${terrainPhrase(facts)}`;
  paragraphs.push(
    appendAtom(
      overviewBase,
      'overview',
      uniqueSubjects([
        ...regionSubjects.slice(0, 2),
        ...settlementSubjects.slice(0, 3),
        worldSubject,
      ]),
      config,
      facts,
      used,
      rng,
    ),
  );

  if (landformSubjects.length) {
    const landform =
      landformSubjects.find(
        (subject) => subject.scope === 'landform' && subject.landform.kind === 'range',
      ) ?? landformSubjects[0];
    const context = contextFor(facts, landform);
    usedAnchors.add(context.from);
    usedAnchors.add(context.to);
    const templates =
      landform.scope === 'landform'
        ? config.templates[landform.landform.kind]
        : config.templates.journey;
    const base =
      pickTemplate(templates, context, rng) ??
      `${context.name}从${context.from}一路伸向${context.to}。`;
    paragraphs.push(appendAtom(base, 'journey', [landform], config, facts, used, rng));
  } else if (routeSubjects.length) {
    const route = routeSubjects[0];
    const context = contextFor(facts, route);
    usedAnchors.add(context.from);
    usedAnchors.add(context.to);
    const base =
      pickTemplate(config.templates.journey, context, rng) ??
      `${context.from}与${context.to}之间由${context.route}相连。`;
    paragraphs.push(appendAtom(base, 'journey', [route], config, facts, used, rng));
  } else {
    paragraphs.push('聚落之间还没有清晰的道路，旅人只能凭地势辨认方向。');
  }

  const mentioned = new Set(
    facts.settlements
      .filter((settlement) => paragraphs.some((paragraph) => paragraph.includes(settlement.name)))
      .map((settlement) => settlement.name),
  );
  const landmark = landmarkSubjects.find(
    (subject) =>
      subject.scope === 'landmark' &&
      !usedAnchors.has(subject.landmark.settlementName) &&
      !mentioned.has(subject.landmark.settlementName),
  );
  if (landmark && landmark.scope === 'landmark') {
    const context = contextFor(facts, landmark);
    const base =
      pickTemplate(config.templates.landmark, context, rng) ?? `旅人常提起${context.name}。`;
    paragraphs.push(appendAtom(base, 'landmark', [landmark], config, facts, used, rng));
  } else {
    const closing =
      pickTemplate(config.templates.closing, baseContext, rng) ?? '地图边缘仍留着一片空白。';
    paragraphs.push(appendAtom(closing, 'closing', [worldSubject], config, facts, used, rng));
  }

  let total = 0;
  const bounded = paragraphs
    .filter(Boolean)
    .slice(0, MAX_PARAGRAPHS)
    .filter((paragraph) => {
      if (total >= MAX_CHRONICLE_CHARS) return false;
      total += paragraph.length;
      return true;
    });
  return {
    version: 1,
    title: facts.world.title,
    summary,
    paragraphs: bounded,
  };
}
