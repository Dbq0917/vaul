'use client';

import React from 'react';
import { Drawer } from 'vaul';

const SNAP_POINTS = [0.25, 0.5, 1] as const;
const PANEL_WIDTH = 360;
const PANEL_SIZES = [240, 400, 700] as const;
const DIRECTIONS = ['bottom', 'right', 'top', 'left'] as const;
type Direction = (typeof DIRECTIONS)[number];

export default function ContainerSnapPage() {
  const [panelEl, setPanelEl] = React.useState<HTMLDivElement | null>(null);
  const [panelHeight, setPanelHeight] = React.useState<number>(400);
  const [direction, setDirection] = React.useState<Direction>('bottom');
  const [dismissible, setDismissible] = React.useState<boolean>(true);
  const [open, setOpen] = React.useState<boolean>(false);
  const [snap, setSnap] = React.useState<number | string | null>(SNAP_POINTS[0]);
  const resizeStateRef = React.useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);

  const activeSnapIndex = SNAP_POINTS.findIndex((point) => point === snap);

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: panelHeight,
    };
  };

  const handleResizePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const resizeState = resizeStateRef.current;
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    const nextHeight = Math.round(resizeState.startHeight + (event.clientY - resizeState.startY));
    setPanelHeight(Math.min(900, Math.max(160, nextHeight)));
  };

  const handleResizePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (resizeStateRef.current?.pointerId === event.pointerId) {
      resizeStateRef.current = null;
    }
  };

  const contentPositionClass =
    direction === 'bottom'
      ? 'absolute inset-x-0 bottom-0 h-full rounded-t-[12px]'
      : direction === 'top'
      ? 'absolute inset-x-0 top-0 h-full rounded-b-[12px]'
      : direction === 'right'
      ? 'absolute inset-y-0 right-0 w-full rounded-l-[12px]'
      : 'absolute inset-y-0 left-0 w-full rounded-r-[12px]';

  return (
    <div data-vaul-drawer-wrapper="" className="flex min-h-screen flex-col items-center bg-white p-4">
      <div className="flex w-full max-w-[420px] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            data-testid="trigger"
            className="rounded-md bg-black px-3 py-1.5 font-medium text-white"
            onClick={() => setOpen(true)}
          >
            Open drawer
          </button>
          <button
            type="button"
            data-testid="close"
            className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium"
            onClick={() => setOpen(false)}
          >
            Close
          </button>
          <span data-testid="drawer-open" className="rounded bg-zinc-100 px-2 py-1 font-mono">
            {open ? 'open' : 'closed'}
          </span>
          <span data-testid="active-snap-index" className="rounded bg-zinc-100 px-2 py-1 font-mono">
            {activeSnapIndex}
          </span>
          <span data-testid="direction-readout" className="rounded bg-zinc-100 px-2 py-1 font-mono">
            {direction}
          </span>
          <span data-testid="dismissible-readout" className="rounded bg-zinc-100 px-2 py-1 font-mono">
            {dismissible ? 'dismissible' : 'non-dismissible'}
          </span>
          <span data-testid="panel-height-readout" className="rounded bg-zinc-100 px-2 py-1 font-mono">
            {panelHeight}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {PANEL_SIZES.map((height) => (
            <button
              key={height}
              type="button"
              data-testid={`size-${height}`}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium"
              onClick={() => setPanelHeight(height)}
            >
              panel {height}
            </button>
          ))}
          {DIRECTIONS.map((value) => (
            <button
              key={value}
              type="button"
              data-testid={`dir-${value}`}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium"
              onClick={() => setDirection(value)}
            >
              {value}
            </button>
          ))}
          <button
            type="button"
            data-testid="mode-dismissible"
            className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium"
            onClick={() => setDismissible(true)}
          >
            dismissible
          </button>
          <button
            type="button"
            data-testid="mode-non-dismissible"
            className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium"
            onClick={() => setDismissible(false)}
          >
            non-dismissible
          </button>
          {SNAP_POINTS.map((point, index) => (
            <button
              key={point}
              type="button"
              data-testid={`snap-${index}`}
              className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-medium"
              onClick={() => setSnap(point)}
            >
              snap {index} ({point})
            </button>
          ))}
        </div>

        <div
          ref={setPanelEl}
          data-testid="panel"
          style={{ width: PANEL_WIDTH, height: panelHeight }}
          className="relative overflow-hidden rounded-xl bg-zinc-300"
        >
          <Drawer.Root
            container={panelEl}
            open={open}
            onOpenChange={setOpen}
            snapPoints={[...SNAP_POINTS]}
            fadeFromIndex={1}
            activeSnapPoint={snap}
            setActiveSnapPoint={setSnap}
            direction={direction}
            dismissible={dismissible}
          >
            <Drawer.Portal>
              <Drawer.Overlay data-testid="overlay" className="absolute inset-0 bg-black/40" />
              <Drawer.Content data-testid="content" className={`bg-zinc-100 shadow-xl ${contentPositionClass}`}>
                <div className="flex h-full flex-col">
                  <div className="flex justify-center pt-2">
                    <Drawer.Handle data-testid="handle" />
                  </div>
                  <Drawer.Title className="px-4 pt-3 text-base font-semibold text-zinc-900">
                    Container snap drawer
                  </Drawer.Title>
                  <p className="px-4 pt-1 text-sm text-zinc-600">
                    Snap offsets are calculated from the panel the drawer is mounted in.
                  </p>
                  <div
                    data-testid="drag-surface"
                    className="mx-4 mt-3 rounded-lg bg-white/80 p-4 text-sm text-zinc-700"
                  >
                    Drag this surface to move between snap positions.
                  </div>
                  <div className="mt-auto p-4">
                    <button
                      type="button"
                      data-testid="drawer-close"
                      className="w-full rounded-md bg-zinc-900 px-3 py-2.5 text-sm font-semibold text-white"
                      onClick={() => setOpen(false)}
                    >
                      Close drawer
                    </button>
                  </div>
                </div>
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
        </div>

        <div
          data-testid="panel-resize-handle"
          role="slider"
          aria-label="Resize panel height"
          aria-valuemin={160}
          aria-valuemax={900}
          aria-valuenow={panelHeight}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          style={{ touchAction: 'none' }}
          className="mx-auto flex h-7 w-44 cursor-ns-resize items-center justify-center rounded-full bg-zinc-400 text-[11px] font-medium text-zinc-800"
        >
          drag to resize panel ({panelHeight}px)
        </div>
      </div>
    </div>
  );
}
