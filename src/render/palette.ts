import type { DamageLevel, Nation, OperationalStatus } from '@/types/data';

/**
 * Original chart palette.
 *
 * Nothing here is taken from any commercial game. The scheme is a period
 * nautical chart — aged paper, sepia ink, a muted sea — with saturated national
 * colours reserved for the vessels so they read clearly against it.
 *
 * Colour is never the only carrier of meaning: every status also has a distinct
 * symbol and outline pattern (see `statusSymbol` and `statusOutline`).
 */

export interface Palette {
  sea: number;
  seaDeep: number;
  land: number;
  landEdge: number;
  coast: number;
  grid: number;
  gridStrong: number;
  ink: number;
  inkFaint: number;
  parchment: number;
  brass: number;
  selection: number;
  user: number;
  userAccuracy: number;
  theatre: number;
  uncertainty: number;
  nations: Record<Nation, number>;
  nationDark: Record<Nation, number>;
  smoke: number;
  smokeDark: number;
  flash: number;
  fire: number;
  splash: number;
  wreck: number;
  captured: number;
}

const CHART: Palette = {
  sea: 0x14313d,
  seaDeep: 0x0d2029,
  land: 0xd9c9a3,
  landEdge: 0xb8a377,
  coast: 0x6d5c3c,
  grid: 0x2c5464,
  gridStrong: 0x3d7086,
  ink: 0xe9dcbe,
  inkFaint: 0x9db3ba,
  parchment: 0xe8dcc0,
  brass: 0xc9a24a,
  selection: 0xffd66b,
  user: 0x35e0d0,
  userAccuracy: 0x35e0d0,
  theatre: 0x4f8fa3,
  uncertainty: 0x7fb6c9,
  nations: {
    British: 0xe4453a,
    French: 0x3f7fd8,
    Spanish: 0xf0c419,
  },
  nationDark: {
    British: 0x8e211a,
    French: 0x1f4a80,
    Spanish: 0x8a6f08,
  },
  smoke: 0xdfe3e6,
  smokeDark: 0x9aa3a8,
  flash: 0xffe9b0,
  fire: 0xff7a2f,
  splash: 0xbcd7e2,
  wreck: 0x2b2b2b,
  captured: 0xb07be0,
};

/**
 * Colour-blind-friendly variant. British / French / Spanish become a blue –
 * orange – white-grey triple, which is separable under deuteranopia,
 * protanopia and tritanopia. Status symbols are unchanged and remain the
 * primary carrier of meaning.
 */
const COLOUR_BLIND: Palette = {
  ...CHART,
  nations: {
    British: 0x0072b2,
    French: 0xe69f00,
    Spanish: 0xf2f2f2,
  },
  nationDark: {
    British: 0x004b76,
    French: 0x8a5f00,
    Spanish: 0x8d8d8d,
  },
  captured: 0xcc79a7,
};

const HIGH_CONTRAST: Palette = {
  ...CHART,
  sea: 0x000000,
  seaDeep: 0x000000,
  land: 0xffffff,
  landEdge: 0x000000,
  coast: 0x000000,
  grid: 0x666666,
  gridStrong: 0x999999,
  ink: 0xffffff,
  inkFaint: 0xcccccc,
  nations: { British: 0xff3b30, French: 0x4fa3ff, Spanish: 0xffe419 },
  nationDark: { British: 0x8b0000, French: 0x00306b, Spanish: 0x8a6f08 },
  smoke: 0xffffff,
  smokeDark: 0xbbbbbb,
};

export function getPalette(options: { colourBlind: boolean; highContrast: boolean }): Palette {
  if (options.highContrast) {
    return options.colourBlind ? { ...HIGH_CONTRAST, nations: COLOUR_BLIND.nations, nationDark: COLOUR_BLIND.nationDark } : HIGH_CONTRAST;
  }
  return options.colourBlind ? COLOUR_BLIND : CHART;
}

/** A short symbol drawn beside a vessel so status never depends on colour. */
export function statusSymbol(status: OperationalStatus): string | null {
  switch (status) {
    case 'captured':
      return '⚑'; // capture pennant
    case 'colours-struck':
      return '▽'; // colours down
    case 'dismasted':
      return '✕';
    case 'disabled':
      return '⊘';
    case 'on-fire':
      return '▲';
    case 'sinking':
      return '▼';
    case 'sunk':
    case 'exploded':
      return '✚';
    case 'withdrawing':
      return '→';
    default:
      return null;
  }
}

export function statusLabel(status: OperationalStatus): string {
  const labels: Record<OperationalStatus, string> = {
    active: 'Active',
    engaged: 'Engaged',
    damaged: 'Damaged',
    'heavily-damaged': 'Heavily damaged',
    disabled: 'Disabled',
    dismasted: 'Dismasted',
    'on-fire': 'On fire',
    'colours-struck': 'Colours struck',
    captured: 'Captured',
    escaped: 'Escaped',
    withdrawing: 'Withdrawing',
    sinking: 'Sinking',
    sunk: 'Sunk',
    exploded: 'Blown up',
  };
  return labels[status];
}

/** Outline dash pattern, a second non-colour channel for status. */
export function statusOutline(status: OperationalStatus): number[] | null {
  switch (status) {
    case 'disabled':
    case 'dismasted':
      return [6, 4];
    case 'colours-struck':
      return [2, 3];
    case 'captured':
      return [10, 3, 2, 3];
    case 'sinking':
      return [1, 4];
    default:
      return null;
  }
}

/** Hull tint for a vessel's *controlling* force at this instant. */
export function controlColour(palette: Palette, controlledBy: Nation, status: OperationalStatus): number {
  if (status === 'sunk' || status === 'exploded' || status === 'sinking') return palette.wreck;
  if (status === 'disabled' || status === 'dismasted') return 0xd08a2a; // amber: degraded
  return palette.nations[controlledBy];
}

export function damageAlpha(damage: DamageLevel): number {
  switch (damage) {
    case 'none':
      return 1;
    case 'light':
      return 0.96;
    case 'moderate':
      return 0.9;
    case 'heavy':
      return 0.82;
    case 'critical':
      return 0.72;
    default:
      return 1;
  }
}

export function hex(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}

/**
 * Daybreak lighting.
 *
 * A subtle warm-to-neutral-to-warm shift across the day. On 21 October 1805 at
 * this latitude sunset was well after the action ended, so the scene never
 * turns to a dramatic sunset while fighting is still in progress.
 */
export function daylightTint(hourOfDay: number): { warmth: number; brightness: number } {
  // 05:30 first light, ~07:15 sunrise, ~18:20 sunset (local apparent time).
  if (hourOfDay < 7.25) {
    const f = Math.max(0, (hourOfDay - 5.5) / 1.75);
    return { warmth: 0.55 - 0.25 * f, brightness: 0.45 + 0.5 * f };
  }
  if (hourOfDay < 16.5) return { warmth: 0.12, brightness: 1 };
  const f = Math.min(1, (hourOfDay - 16.5) / 1.8);
  return { warmth: 0.12 + 0.28 * f, brightness: 1 - 0.22 * f };
}
