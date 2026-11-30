/**
 * Recommend a combination of plants that suit a spot and work well together.
 *
 * Ornamental: a layered planting (structure, middle, groundcover, bulb) that flowers in succession,
 * favours natives and pollinators and avoids two plants of the same genus.
 * Edible: crops plus a herb and a companion flower, using the companion data (bad companions are
 * never combined, good pairs are favoured).
 * Greedy selection: each step adds the candidate with the largest gain for the set so far.
 */
import type { Month, Plant } from '../types';
import { rankPlants, type SpotConditions, type Suitability } from './suitability';

export type CombinationKind = 'ornamental' | 'edible';
export type PlantRole = 'structure' | 'middle' | 'ground' | 'bulb' | 'crop' | 'herb' | 'flower';

export const ROLE_LABEL: Record<PlantRole, string> = {
  structure: 'Structure',
  middle: 'Mid-height',
  ground: 'Groundcover',
  bulb: 'Bulb',
  crop: 'Crop',
  herb: 'Herb',
  flower: 'Companion flower',
};

const TARGETS: Record<CombinationKind, Partial<Record<PlantRole, number>>> = {
  ornamental: { structure: 2, middle: 2, ground: 1, bulb: 1 },
  edible: { crop: 3, herb: 1, flower: 1 },
};

export interface CombinationMember {
  suitability: Suitability;
  role: PlantRole;
}

export interface Combination {
  kind: CombinationKind;
  members: CombinationMember[];
  /** Months (Mar–Oct) in which at least one member flowers. */
  floweringMonths: Month[];
  /** Mar–Oct months with nothing in flower (ornamental only). */
  gaps: Month[];
  natives: number;
  goodPairs: [string, string][];
  /** Short human summary, e.g. "flowers Mar–Oct without gaps · 4 of 6 native". */
  summary: string[];
}

export interface CombinationOptions {
  kind: CombinationKind;
  size?: number;
  /** Plant ids to leave out (e.g. to ask for another combination). */
  exclude?: Set<string>;
  /** Largest spread that fits (e.g. the bed's width); default: no trees, max 4 m tall. */
  maxSpreadM?: number;
}

export function plantRole(p: Plant, kind: CombinationKind): PlantRole | null {
  if (kind === 'edible') {
    if (!p.edible || p.category === 'fruit') return null;
    if (p.category === 'vegetable') return 'crop';
    if (p.category === 'herb') return p.attractsPollinators && (p.ornamental?.flowerColours.length ?? 0) > 0 && p.lifecycle === 'annual' ? 'flower' : 'herb';
    return null;
  }
  if (p.edible) return null;
  if (p.category === 'bulb') return 'bulb';
  if (p.category === 'groundcover' || p.size.heightM < 0.25) return 'ground';
  if (p.category === 'tree' || p.category === 'climber' || ((p.category === 'shrub' || p.category === 'grass') && p.size.heightM >= 1.2)) return 'structure';
  return 'middle';
}

const genus = (p: Plant) => p.names.latin.split(/\s/)[0].toLowerCase();
const SEASON: Month[] = [3, 4, 5, 6, 7, 8, 9, 10];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isBadPair(a: Plant, b: Plant) {
  return !!(a.edible?.badCompanions.includes(b.id) || b.edible?.badCompanions.includes(a.id));
}
function isGoodPair(a: Plant, b: Plant) {
  return !!(a.edible?.goodCompanions.includes(b.id) || b.edible?.goodCompanions.includes(a.id));
}

export function recommendCombination(plants: Plant[], spot: SpotConditions, opts: CombinationOptions): Combination {
  const kind = opts.kind;
  const size = opts.size ?? (kind === 'ornamental' ? 6 : 5);
  const exclude = opts.exclude ?? new Set<string>();
  const fits = (p: Plant) =>
    opts.maxSpreadM !== undefined ? p.size.spreadM <= opts.maxSpreadM : p.category !== 'tree' && p.size.heightM <= 4;

  const ranked = rankPlants(plants, spot);
  const pool = (list: Suitability[]) => list.filter((s) => !exclude.has(s.plant.id) && fits(s.plant) && plantRole(s.plant, kind) !== null);
  let candidates = pool(ranked.good);
  if (candidates.length < size * 2) candidates = [...candidates, ...pool(ranked.possible).filter((s) => s.score >= 0.65)];

  const targets = TARGETS[kind];
  const chosen: CombinationMember[] = [];
  const months = new Set<number>();

  const gain = (s: Suitability, role: PlantRole): number => {
    const p = s.plant;
    if (chosen.some((m) => isBadPair(m.suitability.plant, p))) return -Infinity;
    let g = 2 * s.score;
    // A recommendation should fit without compromise: penalise any weak factor (e.g. too little sun).
    g -= 2 * (1 - Math.min(...s.factors.map((f) => f.score)));
    g += p.nativeBE ? 0.6 : 0;
    g += p.attractsPollinators ? 0.4 : 0;
    g += 0.1 * s.factors.filter((f) => f.score === 1 && f.good).length;
    const inRole = chosen.filter((m) => m.role === role).length;
    const target = targets[role] ?? 0;
    // Filling an empty layer matters more than any single plant bonus (layered planting).
    g += inRole === 0 ? 2 : inRole < target ? 0.5 : -1.5;
    const sameCat = chosen.filter((m) => m.suitability.plant.category === p.category).length;
    g -= 0.5 * Math.max(0, sameCat - 1);
    if (chosen.some((m) => genus(m.suitability.plant) === genus(p))) g -= 1.2;
    if (kind === 'ornamental') {
      const fl = p.ornamental?.floweringMonths ?? [];
      g += 0.3 * fl.filter((m) => SEASON.includes(m as Month) && !months.has(m)).length;
      const winter = p.foliage === 'evergreen' || p.ornamental?.winterInterest;
      if (winter && !chosen.some((m) => m.suitability.plant.foliage === 'evergreen' || m.suitability.plant.ornamental?.winterInterest)) g += 0.5;
    } else {
      g += 0.8 * chosen.filter((m) => isGoodPair(m.suitability.plant, p)).length;
      const harvest = new Set(chosen.flatMap((m) => m.suitability.plant.edible?.harvest ?? []));
      g += 0.1 * (p.edible?.harvest ?? []).filter((m) => !harvest.has(m)).length;
    }
    return g;
  };

  while (chosen.length < size) {
    let best: CombinationMember | null = null;
    let bestGain = -Infinity;
    for (const s of candidates) {
      if (chosen.some((m) => m.suitability.plant.id === s.plant.id)) continue;
      const role = plantRole(s.plant, kind)!;
      const g = gain(s, role);
      if (g > bestGain) {
        bestGain = g;
        best = { suitability: s, role };
      }
    }
    if (!best || bestGain === -Infinity) break;
    chosen.push(best);
    for (const m of best.suitability.plant.ornamental?.floweringMonths ?? []) months.add(m);
  }

  // Present in garden order: structure at the back … groundcover and bulbs at the front.
  const order: PlantRole[] = ['structure', 'middle', 'ground', 'bulb', 'crop', 'herb', 'flower'];
  chosen.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));

  const members = chosen.map((m) => m.suitability.plant);
  const floweringMonths = SEASON.filter((m) => months.has(m));
  const gaps = kind === 'ornamental' ? SEASON.filter((m) => !months.has(m)) : [];
  const natives = members.filter((p) => p.nativeBE).length;
  const goodPairs: [string, string][] = [];
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++)
      if (isGoodPair(members[i], members[j])) goodPairs.push([members[i].names.en, members[j].names.en]);

  const summary: string[] = [];
  if (kind === 'ornamental' && members.length) {
    const all = [...months].sort((a, b) => a - b);
    summary.push(
      all.length === 0
        ? 'no flowers'
        : gaps.length === 0
          ? `flowers ${MONTH[all[0] - 1]}–${MONTH[all[all.length - 1] - 1]} without gaps`
          : `flowers in ${floweringMonths.length} of 8 months (Mar–Oct); gap in ${gaps.map((m) => MONTH[m - 1]).join(', ')}`,
    );
    if (members.some((p) => p.foliage === 'evergreen' || p.ornamental?.winterInterest)) summary.push('something to see in winter');
  }
  if (members.length && (kind === 'ornamental' || natives > 0)) summary.push(`${natives} of ${members.length} native`);
  if (kind === 'edible') summary.push(goodPairs.length ? `${goodPairs.length} good companion pair${goodPairs.length === 1 ? '' : 's'}` : 'no bad companions');
  const bees = members.filter((p) => p.attractsPollinators).length;
  if (bees) summary.push(`${bees} for bees & butterflies`);

  return { kind, members: chosen, floweringMonths, gaps, natives, goodPairs, summary };
}
