import { useEffect, useMemo, useState } from 'react';
import type { Plant, PlantingArea } from '../../domain/types';
import { geometryBBox } from '../../domain/geometry';
import { matchesFilter, recommendCombination, ROLE_LABEL, type CombinationKind, type SpotConditions } from '../../domain/plants';
import { usePlantStore } from '../../state/plantStore';
import { MONTH_NAMES } from './plantDisplay';
import { PlantRow } from './PlantRow';

/** "Aug–Oct", "Mar, May–Jun" */
function monthRanges(ms: number[]): string {
  const s = [...new Set(ms)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parts.push(i === j ? MONTH_NAMES[s[i] - 1] : `${MONTH_NAMES[s[i] - 1]}–${MONTH_NAMES[s[j] - 1]}`);
    i = j;
  }
  return parts.join(', ');
}

function roleNote(p: Plant, role: keyof typeof ROLE_LABEL): string {
  const label = ROLE_LABEL[role];
  if (p.edible) return `${label} · harvest ${monthRanges(p.edible.harvest)}`;
  const fl = p.ornamental?.floweringMonths ?? [];
  return fl.length ? `${label} · flowers ${monthRanges(fl)}` : label;
}

/**
 * The best combination of plants for a spot: layered and flowering in succession (ornamental) or
 * companion-planted (vegetables). Respects the active filters.
 */
export function RecommendedCombo({ spot, bed }: { spot: SpotConditions; bed: PlantingArea | null }) {
  const plants = usePlantStore((s) => s.plants);
  const filter = usePlantStore((s) => s.filter);
  const [kind, setKind] = useState<CombinationKind>(bed?.kind === 'vegetableBed' ? 'edible' : 'ornamental');
  const [exclude, setExclude] = useState<Set<string>>(new Set());

  // A new spot starts from the best combination again; a different bed also resets the type.
  useEffect(() => setExclude(new Set()), [spot]);
  useEffect(() => setKind(bed?.kind === 'vegetableBed' ? 'edible' : 'ornamental'), [bed?.id, bed?.kind]);

  const maxSpreadM = useMemo(() => {
    if (!bed) return undefined;
    const b = geometryBBox(bed.geometry);
    return Math.max(0.3, Math.min(b.maxX - b.minX, b.maxY - b.minY));
  }, [bed]);

  const combo = useMemo(
    () => recommendCombination(plants.filter((p) => matchesFilter(p, filter)), spot, { kind, exclude, maxSpreadM }),
    [plants, filter, spot, kind, exclude, maxSpreadM],
  );

  return (
    <section className="recommended" data-testid="recommended">
      <div className="rec-head">
        <h3>Recommended combination</h3>
      </div>
      <div className="seg wide" role="radiogroup" aria-label="Combination type">
        <button className={`btn ${kind === 'ornamental' ? 'active' : ''}`} role="radio" aria-checked={kind === 'ornamental'} onClick={() => setKind('ornamental')} data-testid="rec-ornamental">
          Ornamental
        </button>
        <button className={`btn ${kind === 'edible' ? 'active' : ''}`} role="radio" aria-checked={kind === 'edible'} onClick={() => setKind('edible')} data-testid="rec-edible">
          Vegetables
        </button>
      </div>
      {combo.members.length === 0 ? (
        <p className="hint">No combination fits this spot with the current filters.</p>
      ) : (
        <>
          <p className="rec-summary" data-testid="rec-summary">
            {combo.summary.join(' · ')}
          </p>
          <ul className="plant-list">
            {combo.members.map((m) => (
              <PlantRow key={m.suitability.plant.id} plant={m.suitability.plant} suitability={m.suitability} note={roleNote(m.suitability.plant, m.role)} />
            ))}
          </ul>
          {combo.goodPairs.length > 0 && (
            <p className="hint">Good neighbours: {combo.goodPairs.map(([a, b]) => `${a} + ${b}`).join(', ')}</p>
          )}
        </>
      )}
      <div className="actions">
        <button
          className="btn"
          onClick={() => setExclude(new Set([...exclude, ...combo.members.slice(0, 2).map((m) => m.suitability.plant.id)]))}
          disabled={combo.members.length === 0}
          data-testid="rec-another"
        >
          Another combination
        </button>
        {exclude.size > 0 && (
          <button className="btn ghost" onClick={() => setExclude(new Set())}>
            Back to the best
          </button>
        )}
      </div>
      <p className="hint">
        {kind === 'ornamental'
          ? 'Chosen from the Good plants: tall structure, mid-height plants, a groundcover and a bulb that share these conditions, flower one after another, and favour natives and bees.'
          : 'Chosen from the Good plants: crops, a herb and a companion flower that are good neighbours (bad companions are never combined).'}
      </p>
    </section>
  );
}
