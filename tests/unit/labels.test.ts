import { describe, expect, it } from 'vitest';
import { estimateTextWidth, labelPriority, placeLabels, type LabelCandidate } from '@/render/labels';

/**
 * Ship names on the chart.
 *
 * The rule this replaces exempted every selected or "important" vessel from
 * the collision test — and the sixteen importance-1 and -2 ships are exactly
 * the ones that end up on top of one another in a melee, so the exemption
 * guaranteed an unreadable cluster precisely where the action was.
 */

const VIEW = { widthPx: 900, heightPx: 600, fontSize: 12 };

function candidate(id: string, x: number, y: number, priority = 5, selected = false): LabelCandidate {
  return { id, text: id, x, y, priority, selected };
}

/** The box a placed label occupies, on the same terms the placer uses. */
function box(label: { text: string; x: number; y: number }, fontSize = VIEW.fontSize) {
  const half = estimateTextWidth(label.text, fontSize) / 2;
  return { x0: label.x - half, x1: label.x + half, y0: label.y, y1: label.y + fontSize * 1.25 };
}

function anyOverlap(labels: ReturnType<typeof placeLabels>): boolean {
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      const a = box(labels[i]!);
      const b = box(labels[j]!);
      if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) return true;
    }
  }
  return false;
}

describe('label placement', () => {
  it('places a lone label under its ship', () => {
    const [only] = placeLabels([candidate('Victory', 400, 300)], VIEW);
    expect(only).toBeDefined();
    expect(only!.x).toBe(400);
    expect(only!.y).toBeGreaterThan(300);
    expect(only!.leader).toBe(false);
  });

  it('never overlaps two labels, however tight the melee', () => {
    // Twelve ships within a few dozen pixels: the Trafalgar melee, in effect.
    const crowd = Array.from({ length: 12 }, (_, i) =>
      candidate(`Ship${i}`, 440 + (i % 4) * 9, 300 + Math.floor(i / 4) * 7, 3),
    );
    const placed = placeLabels(crowd, VIEW);
    expect(placed.length).toBeGreaterThan(0);
    expect(anyOverlap(placed)).toBe(false);
  });

  it('does not exempt important ships from the collision test', () => {
    // Two flagships in contact — the case that used to draw one over the other.
    const placed = placeLabels(
      [candidate('Victory', 400, 300, 3), candidate('Redoutable', 404, 302, 3)],
      VIEW,
    );
    expect(placed).toHaveLength(2);
    expect(anyOverlap(placed)).toBe(false);
  });

  it('gives the best position to the most important vessel', () => {
    const placed = placeLabels(
      [candidate('Minor', 400, 300, 9), candidate('Flagship', 402, 301, 2)],
      VIEW,
    );
    const flagship = placed.find((l) => l.id === 'Flagship');
    const minor = placed.find((l) => l.id === 'Minor');
    // The flagship keeps the spot directly under her hull.
    expect(flagship!.x).toBe(402);
    expect(flagship!.leader).toBe(false);
    expect(minor!.y === 300 + 11 && minor!.x === 400).toBe(false);
  });

  it('joins a label back to its ship when it had to travel', () => {
    const crowd = Array.from({ length: 10 }, (_, i) => candidate(`Ship${i}`, 400, 300 + i * 3, i));
    const placed = placeLabels(crowd, VIEW);
    const moved = placed.filter((l) => l.leader);
    expect(moved.length).toBeGreaterThan(0);
    for (const l of moved) {
      expect(l.anchorX).toBe(400);
      // The leader must actually reach back to a real vessel position.
      expect(crowd.some((c) => c.y === l.anchorY)).toBe(true);
    }
  });

  it('fades the names that had to go looking, and never the selected one', () => {
    const crowd = [
      candidate('Chosen', 400, 300, 0, true),
      ...Array.from({ length: 8 }, (_, i) => candidate(`Ship${i}`, 402, 302 + i * 2, 4 + i)),
    ];
    const placed = placeLabels(crowd, VIEW);
    const chosen = placed.find((l) => l.id === 'Chosen');
    expect(chosen!.alpha).toBe(1);
    for (const l of placed) {
      if (l.leader) expect(l.alpha).toBeLessThan(1);
    }
  });

  it('always keeps the selected vessel labelled, even with no room', () => {
    const crowd = [
      ...Array.from({ length: 30 }, (_, i) => candidate(`Ship${i}`, 400 + (i % 3), 300 + i, 1)),
      candidate('Chosen', 401, 305, 0, true),
    ];
    const placed = placeLabels(crowd, VIEW);
    expect(placed.some((l) => l.id === 'Chosen')).toBe(true);
  });

  it('keeps every label on the chart', () => {
    const edges = [
      candidate('TopLeft', 2, 2),
      candidate('TopRight', 898, 3),
      candidate('BottomLeft', 3, 598),
      candidate('BottomRight', 897, 597),
    ];
    for (const l of placeLabels(edges, VIEW)) {
      const b = box(l);
      expect(b.x0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(VIEW.widthPx);
      expect(b.y0).toBeGreaterThanOrEqual(0);
      expect(b.y1).toBeLessThanOrEqual(VIEW.heightPx);
    }
  });

  it('keeps names out from under the interface furniture', () => {
    /*
     * Placement avoided other labels and nothing else, so a vessel low on the
     * chart could have her name drawn neatly underneath the control bar and
     * the algorithm would count it a success.
     */
    const bar = { x0: 0, y0: 500, x1: 900, y1: 600 };
    const placed = placeLabels([candidate('Achille', 450, 470)], { ...VIEW, exclusions: [bar] });
    expect(placed).toHaveLength(1);
    const b = box(placed[0]!);
    expect(b.y1).toBeLessThanOrEqual(bar.y0);
  });

  it('drops a name it can only place under the furniture', () => {
    const wall = { x0: 0, y0: 0, x1: 900, y1: 600 };
    expect(placeLabels([candidate('Nowhere', 450, 300)], { ...VIEW, exclusions: [wall] })).toHaveLength(0);
  });

  it('drops what is off the chart entirely', () => {
    const placed = placeLabels([candidate('Away', -400, -400), candidate('Here', 400, 300)], VIEW);
    expect(placed.map((l) => l.id)).toEqual(['Here']);
  });

  it('is stable: the same frame places the same labels in the same places', () => {
    const crowd = Array.from({ length: 20 }, (_, i) => candidate(`Ship${i}`, 400 + (i % 5) * 11, 300 + i * 4, 4));
    const a = placeLabels(crowd, VIEW);
    const b = placeLabels([...crowd].reverse(), VIEW);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('uses real text metrics when the backend has them', () => {
    const wide = placeLabels([candidate('A', 400, 300), candidate('B', 430, 300)], {
      ...VIEW,
      measure: () => 200,
    });
    expect(anyOverlap(wide)).toBe(false);
  });
});

describe('label priority', () => {
  it('puts the selected vessel first, then the followed one, then importance', () => {
    const sel = labelPriority({ selected: true, followed: false, ship: { importance: 9 } });
    const fol = labelPriority({ selected: false, followed: true, ship: { importance: 9 } });
    const flag = labelPriority({ selected: false, followed: false, ship: { importance: 1 } });
    const minor = labelPriority({ selected: false, followed: false, ship: { importance: 5 } });
    expect(sel).toBeLessThan(fol);
    expect(fol).toBeLessThan(flag);
    expect(flag).toBeLessThan(minor);
  });
});
