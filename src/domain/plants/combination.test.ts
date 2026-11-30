import { describe, expect, it } from 'vitest';
import { BUILTIN_PLANTS } from '../../data/plants';
import { DEFAULT_SITE } from '../../data/defaults';
import { plantRole, recommendCombination, type SpotConditions } from './index';

const spot = (sunHours: number, soil: Partial<SpotConditions['soil']> = {}): SpotConditions => ({
  sunHours,
  soil: { ...DEFAULT_SITE.soil, ...soil },
  zones: [],
  usdaZone: '8a',
});
const genus = (latin: string) => latin.split(' ')[0];

describe('recommended combination', () => {
  it('builds a layered ornamental planting for sunny dry acid sand', () => {
    const c = recommendCombination(BUILTIN_PLANTS, spot(9), { kind: 'ornamental' });
    const ps = c.members.map((m) => m.suitability.plant);
    expect(ps).toHaveLength(6);
    expect(new Set(ps.map((p) => p.id)).size).toBe(6);
    expect(new Set(ps.map((p) => genus(p.names.latin))).size).toBe(6);
    expect(c.members.every((m) => m.suitability.group === 'good')).toBe(true);
    const roles = new Set(c.members.map((m) => m.role));
    for (const r of ['structure', 'middle', 'ground', 'bulb'] as const) expect(roles.has(r), r).toBe(true);
    expect(c.natives).toBeGreaterThanOrEqual(3);
    expect(c.floweringMonths.length).toBeGreaterThanOrEqual(6);
    expect(ps.some((p) => p.edible)).toBe(false);
    expect(ps.some((p) => p.category === 'tree')).toBe(false);
    expect(c.summary.join(' ')).toMatch(/native/);
  });

  it('chooses shade plants for a shady spot', () => {
    const c = recommendCombination(BUILTIN_PLANTS, spot(1.5), { kind: 'ornamental' });
    expect(c.members.length).toBeGreaterThanOrEqual(5);
    expect(c.members.every((m) => m.suitability.plant.needs.sun.includes('shade') || m.suitability.plant.needs.sun.includes('partialShade'))).toBe(true);
  });

  it('builds a vegetable combination without bad companions', () => {
    const veg = spot(8, { texture: 'loamySand', pH: 6.8, moisture: 'moderate', organicMatter: 'high' });
    const c = recommendCombination(BUILTIN_PLANTS, veg, { kind: 'edible' });
    const ps = c.members.map((m) => m.suitability.plant);
    expect(ps).toHaveLength(5);
    for (const a of ps) for (const b of ps) expect(a.edible!.badCompanions.includes(b.id), `${a.id}×${b.id}`).toBe(false);
    expect(c.goodPairs.length).toBeGreaterThanOrEqual(2);
    expect(c.members.filter((m) => m.role === 'crop').length).toBeGreaterThanOrEqual(2);
    expect(c.members.some((m) => m.role === 'herb' || m.role === 'flower')).toBe(true);
  });

  it('gives a different combination when plants are excluded, and respects size limits', () => {
    const first = recommendCombination(BUILTIN_PLANTS, spot(9), { kind: 'ornamental' });
    const ex = new Set(first.members.slice(0, 2).map((m) => m.suitability.plant.id));
    const second = recommendCombination(BUILTIN_PLANTS, spot(9), { kind: 'ornamental', exclude: ex });
    expect(second.members.some((m) => ex.has(m.suitability.plant.id))).toBe(false);
    const small = recommendCombination(BUILTIN_PLANTS, spot(9), { kind: 'ornamental', maxSpreadM: 1 });
    expect(small.members.every((m) => m.suitability.plant.size.spreadM <= 1)).toBe(true);
  });

  it('assigns roles sensibly', () => {
    const p = (id: string) => BUILTIN_PLANTS.find((x) => x.id === id)!;
    expect(plantRole(p('crocus-tommasinianus'), 'ornamental')).toBe('bulb');
    expect(plantRole(p('cytisus-scoparius'), 'ornamental')).toBe('structure');
    expect(plantRole(p('calluna-vulgaris'), 'ornamental')).toBe('middle');
    expect(plantRole(p('thymus-serpyllum'), 'ornamental')).toBe('ground');
    expect(plantRole(p('nasturtium'), 'edible')).toBe('flower');
    expect(plantRole(p('chives'), 'edible')).toBe('herb');
    expect(plantRole(p('tomato'), 'ornamental')).toBeNull();
  });
});
