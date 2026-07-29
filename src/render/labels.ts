/**
 * Where the ship names go.
 *
 * The old rule was one line long: reject a label that overlaps one already
 * placed, *unless* the vessel is selected or important. Sixteen vessels carry
 * importance 1 or 2 — the flagships and the ships everybody has heard of — and
 * they are precisely the ones that end up on top of one another in the middle
 * of a melee, so the exemption guaranteed an unreadable cluster exactly where
 * the action was. It also meant a label could only ever sit in one place, so a
 * name that clashed was simply lost even when there was clear water an inch
 * away.
 *
 * This does three things instead:
 *
 *  - **Priority decides who gets the good position, not who may overlap.**
 *    Candidates are placed in priority order and nothing is exempt from the
 *    collision test, so an important vessel wins the spot under her hull and a
 *    minor one goes round her rather than through her.
 *  - **A label that cannot sit under its hull looks for somewhere it can**,
 *    working outwards through a ring of positions. When it ends up somewhere a
 *    reader would not connect to the right ship, it is drawn with a leader line
 *    back to her.
 *  - **What still cannot be placed fades rather than flickering.** In a tight
 *    melee the lowest-priority names drop out, which is what a chart engraver
 *    would have done.
 *
 * All of it is screen-space and stateless: same camera, same frame, same
 * placement, in either rendering backend.
 */

export interface LabelCandidate {
  id: string;
  text: string;
  /** Screen position of the vessel herself. */
  x: number;
  y: number;
  /** Lower is more important. Selected and followed vessels come first. */
  priority: number;
  selected: boolean;
}

export interface PlacedLabel {
  id: string;
  text: string;
  /** Where the label is drawn (its top-centre). */
  x: number;
  y: number;
  /** The vessel it belongs to, for the leader line. */
  anchorX: number;
  anchorY: number;
  alpha: number;
  /** True when the label is far enough from its vessel to need a leader. */
  leader: boolean;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Positions a label may take, as offsets from the vessel, nearest first.
 *
 * `w` is the label's half-width, so the side positions clear the hull by the
 * width of the text rather than by a fixed guess.
 */
function candidateOffsets(halfWidth: number, lineHeight: number): { dx: number; dy: number; leader: boolean }[] {
  const gap = 11;
  const side = halfWidth + 14;
  return [
    { dx: 0, dy: gap, leader: false },
    { dx: 0, dy: -gap - lineHeight, leader: false },
    { dx: side, dy: -lineHeight / 2, leader: false },
    { dx: -side, dy: -lineHeight / 2, leader: false },
    { dx: 0, dy: gap + lineHeight * 1.5, leader: true },
    { dx: 0, dy: -gap - lineHeight * 2.5, leader: true },
    { dx: side, dy: gap + lineHeight, leader: true },
    { dx: -side, dy: gap + lineHeight, leader: true },
    { dx: side, dy: -gap - lineHeight * 2, leader: true },
    { dx: -side, dy: -gap - lineHeight * 2, leader: true },
    { dx: 0, dy: gap + lineHeight * 3, leader: true },
    { dx: 0, dy: -gap - lineHeight * 4, leader: true },
  ];
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/**
 * Rough width of a string at a given size.
 *
 * A caller with a real text metric should pass one; this is close enough for
 * the serif the chart uses and costs nothing, which matters because it runs for
 * every visible vessel on every frame.
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.5;
}

export function placeLabels(
  candidates: readonly LabelCandidate[],
  options: {
    widthPx: number;
    heightPx: number;
    fontSize: number;
    /** Real text metrics, where the backend has them. */
    measure?: (text: string, fontSize: number) => number;
    /** Labels below this priority fade when the chart is crowded. */
    maxLabels?: number;
    /**
     * Screen regions a label may not be placed under.
     *
     * Names avoided one another and nothing else, so a vessel at the foot of
     * the chart could have her name drawn underneath the control bar or the
     * heads-up display and be unreadable while the algorithm considered the
     * placement a success. The interface furniture is passed in as rectangles
     * and treated exactly like an already-placed label.
     */
    exclusions?: readonly { x0: number; y0: number; x1: number; y1: number }[];
  },
): PlacedLabel[] {
  const { widthPx, heightPx, fontSize } = options;
  const measure = options.measure ?? estimateTextWidth;
  const lineHeight = fontSize * 1.25;
  const maxLabels = options.maxLabels ?? 60;

  // Most important first; ties broken by id so the order never depends on the
  // iteration order of whatever produced the list.
  const ordered = [...candidates].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

  // The furniture is already on the chart, so it occupies its space first.
  const taken: Rect[] = [...(options.exclusions ?? [])];
  const out: PlacedLabel[] = [];

  for (const c of ordered) {
    if (out.length >= maxLabels) break;
    // Off the chart entirely, with a margin so a label does not pop at the edge.
    if (c.x < -100 || c.y < -60 || c.x > widthPx + 100 || c.y > heightPx + 60) continue;

    const halfWidth = measure(c.text, fontSize) / 2;
    let put: PlacedLabel | null = null;

    for (const offset of candidateOffsets(halfWidth, lineHeight)) {
      const x = c.x + offset.dx;
      const y = c.y + offset.dy;
      const rect: Rect = {
        x0: x - halfWidth - 2,
        y0: y - 2,
        x1: x + halfWidth + 2,
        y1: y + lineHeight + 2,
      };
      // Keep it on the chart: a name half off the edge is worse than one moved.
      if (rect.x0 < 0 || rect.x1 > widthPx || rect.y0 < 0 || rect.y1 > heightPx) continue;
      if (taken.some((t) => overlaps(rect, t))) continue;
      taken.push(rect);
      put = {
        id: c.id,
        text: c.text,
        x,
        y,
        anchorX: c.x,
        anchorY: c.y,
        alpha: 1,
        leader: offset.leader,
      };
      break;
    }

    /*
     * A selected vessel is never dropped. Everything else that cannot find
     * clear water is: crowding the name in would defeat the point of moving
     * the others out of its way.
     */
    if (!put && c.selected) {
      const x = c.x;
      const y = c.y + 11;
      taken.push({ x0: x - halfWidth - 2, y0: y - 2, x1: x + halfWidth + 2, y1: y + lineHeight + 2 });
      put = { id: c.id, text: c.text, x, y, anchorX: c.x, anchorY: c.y, alpha: 1, leader: false };
    }
    if (!put) continue;

    /*
     * Priority fading. The names that had to go looking for a place are the
     * ones the reader is least likely to be after, so they are drawn back a
     * little and the chart reads from the important names outwards.
     */
    put.alpha = c.selected ? 1 : put.leader ? 0.72 : 0.92;
    out.push(put);
  }

  return out;
}

/**
 * The order names are placed in.
 *
 * Selected first, then the vessel the camera is holding, then the vessels the
 * reconstruction marks as important, then everyone else.
 */
export function labelPriority(v: {
  selected: boolean;
  followed: boolean;
  ship: { importance: number };
}): number {
  if (v.selected) return 0;
  if (v.followed) return 1;
  return 2 + v.ship.importance;
}
