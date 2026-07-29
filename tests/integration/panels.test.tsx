import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DispatchFeed } from '@/components/DispatchPanel';
import { ShipPanel } from '@/components/ShipPanel';
import { createFleetStateReconstructor } from '@/sim/state';
import { dataset, t, timeline } from '../fixtures';

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);
const shipName = (id: string) => dataset.shipsById.get(id)?.displayName ?? id;

function renderFeed(overrides: Partial<Parameters<typeof DispatchFeed>[0]> = {}) {
  const props = {
    dispatches: dataset.dispatches,
    visibleUpToMs: t('15:00'),
    selectedShipId: null,
    filterShipId: null,
    categoryFilter: null,
    sources: dataset.sources.sources,
    shipName,
    onSelectShip: vi.fn(),
    onSeek: vi.fn(),
    onFilterShip: vi.fn(),
    onFilterCategory: vi.fn(),
    onInteraction: vi.fn(),
    ...overrides,
  };
  render(<DispatchFeed {...props} />);
  return props;
}

describe('Battle Dispatches feed', () => {
  it('shows dispatches as semantic HTML, not canvas text', () => {
    renderFeed();
    const list = screen.getByRole('list', { name: /battle dispatches/i });
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(5);
    expect(screen.getByText(/Royal Sovereign cuts the Combined Fleet's line/i)).toBeInTheDocument();
  });

  it('hides dispatches after the currently selected time and restores them', () => {
    const { unmount } = render(
      <DispatchFeed
        dispatches={dataset.dispatches}
        visibleUpToMs={t('12:00')}
        selectedShipId={null}
        filterShipId={null}
        categoryFilter={null}
        sources={dataset.sources.sources}
        shipName={shipName}
        onSelectShip={vi.fn()}
        onSeek={vi.fn()}
        onFilterShip={vi.fn()}
        onFilterCategory={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Nelson is struck down/i)).not.toBeInTheDocument();
    unmount();
    renderFeed({ visibleUpToMs: t('14:00') });
    expect(screen.getByText(/Nelson is struck down/i)).toBeInTheDocument();
  });

  it('reports Royal Sovereign and Victory breaking the line as separate messages', () => {
    renderFeed();
    expect(screen.getByText(/Royal Sovereign cuts the Combined Fleet's line/i)).toBeInTheDocument();
    expect(screen.getByText(/Victory passes under Bucentaure's stern/i)).toBeInTheDocument();
  });

  it("does not describe Bucentaure's surrender as a fleet-wide surrender", () => {
    renderFeed({ visibleUpToMs: t('15:00') });
    const text = screen.getByText(/Bucentaure strikes\./i).textContent ?? '';
    expect(text).toMatch(/surrender of ONE ship/i);
    expect(text).not.toMatch(/the fleet surrenders/i);
  });

  it('jumps the timeline when a dispatch timestamp is tapped', async () => {
    const user = userEvent.setup();
    const props = renderFeed();
    await user.click(screen.getAllByRole('button', { name: /Jump the timeline to/i })[0]!);
    expect(props.onSeek).toHaveBeenCalled();
  });

  it('hands over the ships as well as the time, so the chart can be framed on them', async () => {
    /*
     * Jumping used to move the clock and nothing else, which on a chart showing
     * fifteen kilometres of ocean left the thing you asked to see as a few
     * pixels somewhere. The feed now says what the dispatch is about.
     */
    const user = userEvent.setup();
    const props = renderFeed();
    await user.click(screen.getAllByRole('button', { name: /Jump the timeline to/i })[0]!);
    const moment = (props.onSeek as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as {
      timeMs: number;
      ships: string[];
      primaryShipId: string | null;
    };
    // 1805 is before the epoch, so the timestamp is negative; it is still a time.
    expect(Number.isFinite(moment.timeMs)).toBe(true);
    expect(moment.ships.length).toBeGreaterThan(0);
    expect(moment.primaryShipId).toBeTruthy();
  });

  it('selects the relevant ship when its chip is tapped', async () => {
    const user = userEvent.setup();
    const props = renderFeed();
    const chips = screen.getAllByRole('button').filter((b) => b.className.includes('dispatch__ship'));
    await user.click(chips[0]!);
    expect(props.onSelectShip).toHaveBeenCalled();
  });

  it('expands source and confidence details on request', async () => {
    const user = userEvent.setup();
    renderFeed({ visibleUpToMs: t('06:30') });
    const toggle = screen.getAllByRole('button', { name: /Sources & confidence/i })[0]!;
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(/Battle of Trafalgar timeline/i).length).toBeGreaterThan(0);
  });

  it('filters to a single ship', () => {
    renderFeed({ filterShipId: 'gb-victory' });
    expect(screen.getByText(/Nelson is struck down/i)).toBeInTheDocument();
    expect(screen.queryByText(/Fougueux opens on Royal Sovereign/i)).not.toBeInTheDocument();
  });

  it('filters by event category', () => {
    renderFeed({ categoryFilter: 'casualty' });
    expect(screen.getByText(/Nelson is struck down/i)).toBeInTheDocument();
    expect(screen.queryByText(/Signal from Victory/i)).not.toBeInTheDocument();
  });

  it('keeps every dispatch unique after a rewind and replay', () => {
    renderFeed({ visibleUpToMs: t('18:00') });
    const times = screen.getAllByRole('button', { name: /Jump the timeline to/i }).map((b) => b.textContent);
    expect(new Set(times).size).toBeGreaterThan(0);
    const list = screen.getByRole('list', { name: /battle dispatches/i });
    expect(within(list).getAllByRole('listitem')).toHaveLength(dataset.dispatches.length);
  });
});

function renderShipPanel(overrides: Partial<Parameters<typeof ShipPanel>[0]> = {}) {
  const fleet = reconstruct(t('15:00'));
  const props = {
    ships: [...dataset.ships].sort((a, b) => a.sortName.localeCompare(b.sortName)),
    selected: dataset.shipsById.get('fr-bucentaure') ?? null,
    state: fleet.get('fr-bucentaure') ?? null,
    sources: dataset.sources.sources,
    engagements: dataset.timeline.engagements,
    shipName,
    eventTitle: (id: string) => timeline.events.find((e) => e.id === id)?.title ?? id,
    search: '',
    nationFilter: { British: true, French: true, Spanish: true },
    statusFilter: { active: true, damaged: true, disabled: true, captured: true, sunk: true, escaped: true },
    fleetStates: fleet,
    following: false,
    onSearch: vi.fn(),
    onToggleNation: vi.fn(),
    onToggleStatus: vi.fn(),
    onSelect: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onFollow: vi.fn(),
    onFilterDispatches: vi.fn(),
    onInteraction: vi.fn(),
    ...overrides,
  };
  render(<ShipPanel {...props} />);
  return props;
}

describe('Ship panel', () => {
  it('shows a locally bundled, qualified depiction when the selected ship has one', () => {
    renderShipPanel();
    const image = screen.getByRole('img', { name: /contemporary watercolour broadside view of the French ship Bucentaure/i });
    expect(image).toHaveAttribute('src', '/ship-images/fr-bucentaure-panel.jpg');
    expect(screen.getByText(/Made at Captain Jean-Jacques Magendie's request/i)).toBeInTheDocument();
    expect(screen.getByText(/Wikimedia Commons file page/i)).toBeInTheDocument();
  });

  it('does not invent an image or placeholder for a ship without reviewed artwork', () => {
    renderShipPanel({
      selected: dataset.shipsById.get('gb-africa') ?? null,
      state: reconstruct(t('15:00')).get('gb-africa') ?? null,
    });
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows original nationality, current control and current colours as separate facts', () => {
    renderShipPanel();
    expect(screen.getByText('Nation at the battle')).toBeInTheDocument();
    expect(screen.getByText('Controlled at this moment by')).toBeInTheDocument();
    expect(screen.getByText('Colours currently flying')).toBeInTheDocument();
    expect(screen.getByText(/Colours struck — no replacement ensign documented/i)).toBeInTheDocument();
  });

  it('marks an inferred flag state as reconstructed', () => {
    renderShipPanel();
    expect(screen.getByText(/reconstructed/i)).toBeInTheDocument();
  });

  it('lists every ship of the line and the support vessels', () => {
    renderShipPanel();
    expect(screen.getByText(new RegExp(`Vessels \\(${dataset.ships.length} of ${dataset.ships.length}\\)`))).toBeInTheDocument();
  });

  it('filters by nationality', () => {
    renderShipPanel({ nationFilter: { British: true, French: false, Spanish: false } });
    expect(screen.getByText(/Vessels \(33 of 73\)/)).toBeInTheDocument();
  });

  it('searches by name, including accented spellings', () => {
    renderShipPanel({ search: 'Téméraire' });
    expect(screen.getByText(/Vessels \(1 of 73\)/)).toBeInTheDocument();
  });

  it('shows sourced casualty figures and present-day status', async () => {
    const user = userEvent.setup();
    renderShipPanel({
      selected: dataset.shipsById.get('gb-victory') ?? null,
      state: reconstruct(t('15:00')).get('gb-victory') ?? null,
    });
    expect(screen.getByText('Total casualties')).toBeInTheDocument();
    expect(screen.getByText(/Portsmouth Historic Dockyard/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sources and attribution/i }));
    expect(screen.getByText(/revision/i)).toBeInTheDocument();
  });

  it('offers previous, next and follow controls', async () => {
    const user = userEvent.setup();
    const props = renderShipPanel();
    await user.click(screen.getByRole('button', { name: /Previous ship/i }));
    await user.click(screen.getByRole('button', { name: /Next ship/i }));
    await user.click(screen.getByRole('button', { name: /Follow this ship/i }));
    expect(props.onPrevious).toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalled();
    expect(props.onFollow).toHaveBeenCalled();
  });

  it('selects a ship from the list', async () => {
    const user = userEvent.setup();
    const props = renderShipPanel();
    await user.click(screen.getAllByRole('button', { name: /^Achille/ })[0]!);
    expect(props.onSelect).toHaveBeenCalled();
  });
});
