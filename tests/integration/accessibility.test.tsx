import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { Controls } from '@/components/Controls';
import { ShipPanel } from '@/components/ShipPanel';
import { DispatchFeed } from '@/components/DispatchPanel';
import { HelpScreen } from '@/components/Screens';
import { Welcome } from '@/components/Welcome';
import { createFleetStateReconstructor } from '@/sim/state';
import { dataset, t, timeline } from '../fixtures';

const reconstruct = createFleetStateReconstructor(dataset.ships, timeline.events);

async function auditViolations(container: HTMLElement): Promise<axe.Result[]> {
  const results = await axe.run(container, {
    // Colour contrast cannot be evaluated in jsdom, which has no layout or
    // computed colours; it is checked in the Playwright suite instead.
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations;
}

describe('automated accessibility checks', () => {
  it('the welcome screen has no violations', async () => {
    const { container } = render(
      <Welcome
        onGo={vi.fn()}
        locationChoice="not-asked"
        onOpenHelp={vi.fn()}
        onOpenOffline={vi.fn()}
        appVersion="1.0.0"
        dataVersion="1.0.0"
      />,
    );
    expect(await auditViolations(container)).toEqual([]);
  });

  it('the control bar has no violations', async () => {
    const { container } = render(
      <Controls
        timeMs={timeline.metadata.startMs}
        startMs={timeline.metadata.startMs}
        endMs={timeline.metadata.endMs}
        playing={false}
        speed={60}
        markers={timeline.events.filter((e) => e.marker)}
        precisionLabel="approximate time"
        visible
        viewMode="fit"
        onPlayPause={vi.fn()}
        onReset={vi.fn()}
        onSeek={vi.fn()}
        onStep={vi.fn()}
        onSpeed={vi.fn()}
        onDynamicSpeed={vi.fn()}
        dynamicSpeed={false}
        soundEnabled
        onToggleSound={vi.fn()}
        onReverse={vi.fn()}
        onScrubStart={vi.fn()}
        onScrubEnd={vi.fn()}
        onZoom={vi.fn()}
        onViewMode={vi.fn()}
        onInteraction={vi.fn()}
        onHoverChange={vi.fn()}
      />,
    );
    expect(await auditViolations(container)).toEqual([]);
  });

  it('the dispatch feed has no violations', async () => {
    const { container } = render(
      <DispatchFeed
        dispatches={dataset.dispatches}
        visibleUpToMs={t('16:00')}
        selectedShipId={null}
        filterShipId={null}
        categoryFilter={null}
        sources={dataset.sources.sources}
        shipName={(id) => dataset.shipsById.get(id)?.displayName ?? id}
        onSelectShip={vi.fn()}
        onSeek={vi.fn()}
        onFilterShip={vi.fn()}
        onFilterCategory={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );
    expect(await auditViolations(container)).toEqual([]);
  });

  it('the ship record has no violations', async () => {
    const fleet = reconstruct(t('15:00'));
    const { container } = render(
      <ShipPanel
        ships={dataset.ships}
        selected={dataset.shipsById.get('gb-victory') ?? null}
        state={fleet.get('gb-victory') ?? null}
        sources={dataset.sources.sources}
        engagements={dataset.timeline.engagements}
        shipName={(id) => dataset.shipsById.get(id)?.displayName ?? id}
        eventTitle={(id) => dataset.timeline.events.find((e) => e.id === id)?.title ?? id}
        search=""
        nationFilter={{ British: true, French: true, Spanish: true }}
        statusFilter={{ active: true, damaged: true, disabled: true, captured: true, sunk: true, escaped: true }}
        fleetStates={fleet}
        following={false}
        onSearch={vi.fn()}
        onToggleNation={vi.fn()}
        onToggleStatus={vi.fn()}
        onSelect={vi.fn()}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onFollow={vi.fn()}
        onFilterDispatches={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );
    expect(await auditViolations(container)).toEqual([]);
  });

  it('the help screen has no violations', async () => {
    const { container } = render(<HelpScreen onClose={vi.fn()} />);
    expect(await auditViolations(container)).toEqual([]);
  });
});

describe('accessible names and semantics', () => {
  it('gives every control an accessible name', () => {
    render(
      <Controls
        timeMs={timeline.metadata.startMs}
        startMs={timeline.metadata.startMs}
        endMs={timeline.metadata.endMs}
        playing
        speed={60}
        markers={[]}
        precisionLabel="approximate time"
        visible
        viewMode="action"
        onPlayPause={vi.fn()}
        onReset={vi.fn()}
        onSeek={vi.fn()}
        onStep={vi.fn()}
        onSpeed={vi.fn()}
        onDynamicSpeed={vi.fn()}
        dynamicSpeed={false}
        soundEnabled
        onToggleSound={vi.fn()}
        onReverse={vi.fn()}
        onScrubStart={vi.fn()}
        onScrubEnd={vi.fn()}
        onZoom={vi.fn()}
        onViewMode={vi.fn()}
        onInteraction={vi.fn()}
        onHoverChange={vi.fn()}
      />,
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAccessibleName();
    }
  });

  it('makes ship information available as semantic HTML rather than canvas text', () => {
    const fleet = reconstruct(t('15:00'));
    render(
      <ShipPanel
        ships={dataset.ships}
        selected={dataset.shipsById.get('gb-victory') ?? null}
        state={fleet.get('gb-victory') ?? null}
        sources={dataset.sources.sources}
        engagements={dataset.timeline.engagements}
        shipName={(id) => dataset.shipsById.get(id)?.displayName ?? id}
        eventTitle={(id) => dataset.timeline.events.find((e) => e.id === id)?.title ?? id}
        search=""
        nationFilter={{ British: true, French: true, Spanish: true }}
        statusFilter={{ active: true, damaged: true, disabled: true, captured: true, sunk: true, escaped: true }}
        fleetStates={fleet}
        following={false}
        onSearch={vi.fn()}
        onToggleNation={vi.fn()}
        onToggleStatus={vi.fn()}
        onSelect={vi.fn()}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onFollow={vi.fn()}
        onFilterDispatches={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );
    expect(screen.getByRole('article', { name: /Record for Victory/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Victory' })).toBeInTheDocument();
  });

  it('does not rely on colour alone for status', () => {
    const fleet = reconstruct(t('15:00'));
    render(
      <ShipPanel
        ships={dataset.ships}
        selected={dataset.shipsById.get('fr-bucentaure') ?? null}
        state={fleet.get('fr-bucentaure') ?? null}
        sources={dataset.sources.sources}
        engagements={dataset.timeline.engagements}
        shipName={(id) => dataset.shipsById.get(id)?.displayName ?? id}
        eventTitle={(id) => dataset.timeline.events.find((e) => e.id === id)?.title ?? id}
        search=""
        nationFilter={{ British: true, French: true, Spanish: true }}
        statusFilter={{ active: true, damaged: true, disabled: true, captured: true, sunk: true, escaped: true }}
        fleetStates={fleet}
        following={false}
        onSearch={vi.fn()}
        onToggleNation={vi.fn()}
        onToggleStatus={vi.fn()}
        onSelect={vi.fn()}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onFollow={vi.fn()}
        onFilterDispatches={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );
    // Status is spelled out in words as well as being drawn in colour.
    expect(screen.getByText('Captured')).toBeInTheDocument();
  });
});
