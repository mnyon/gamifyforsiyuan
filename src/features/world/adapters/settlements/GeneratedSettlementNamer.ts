import type { SettlementNames } from '../../application/settlements/Settlement.js';
import type { SettlementNamer } from '../../application/settlements/SettlementRepository.js';
import type { RandomSource } from '../../application/shared/GenerationPorts.js';

const HEAD = ['Alder', 'Briar', 'Cedar', 'Dorne', 'Elm', 'Fen', 'Grey', 'Harrow', 'Iris', 'Lorn'];
const TAIL = ['ford', 'mere', 'wick', 'haven', 'crest', 'vale', 'moor', 'reach', 'fell', 'gate'];

/** In-memory namer: no bundled GeoNames data, no file I/O. */
export class GeneratedSettlementNamer implements SettlementNamer {
  makeLabels(cityCount: number, townCount: number, random: RandomSource): SettlementNames {
    const settlementNames: string[] = [];
    for (let i = 0; i < cityCount * 2 + townCount; i++)
      settlementNames.push(random.pick(HEAD) + random.pick(TAIL));

    const territoryNames: string[] = [];
    for (let i = 0; i < cityCount; i++) territoryNames.push(random.pick(HEAD).toLowerCase() + 'ia');

    return { settlementNames, territoryNames };
  }
}
