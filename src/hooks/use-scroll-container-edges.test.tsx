/** @vitest-environment happy-dom */
import { act, render, screen } from '@testing-library/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useScrollContainerEdges } from './use-scroll-container-edges';

function mockScrollMetrics(
  element: HTMLElement,
  metrics: { scrollHeight: number; clientHeight: number; scrollTop?: number },
) {
  Object.defineProperty(element, 'scrollHeight', {
    configurable: true,
    get: () => metrics.scrollHeight,
  });
  Object.defineProperty(element, 'clientHeight', {
    configurable: true,
    get: () => metrics.clientHeight,
  });
  Object.defineProperty(element, 'scrollTop', {
    configurable: true,
    writable: true,
    value: metrics.scrollTop ?? 0,
  });
}

function EdgeProbe({
  itemCount,
  metrics,
}: {
  itemCount: number;
  metrics: { scrollHeight: number; clientHeight: number; scrollTop?: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const edges = useScrollContainerEdges(ref);

  useLayoutEffect(() => {
    if (ref.current) mockScrollMetrics(ref.current, metrics);
    ref.current?.dispatchEvent(new Event('scroll'));
  }, [itemCount, metrics]);

  return (
    <div>
      <div
        ref={ref}
        data-testid="scroll"
        style={{ height: metrics.clientHeight, overflow: 'auto' }}
      >
        {Array.from({ length: itemCount }, (_, index) => (
          <div key={index}>Row {index + 1}</div>
        ))}
      </div>
      <output data-testid="edges">
        {JSON.stringify({
          atTop: edges.atTop,
          atBottom: edges.atBottom,
          isScrollable: edges.isScrollable,
        })}
      </output>
    </div>
  );
}

function readEdges() {
  return JSON.parse(screen.getByTestId('edges').textContent ?? '{}') as {
    atTop: boolean;
    atBottom: boolean;
    isScrollable: boolean;
  };
}

describe('useScrollContainerEdges', () => {
  it('reports a short list as not scrollable', () => {
    render(<EdgeProbe itemCount={2} metrics={{ scrollHeight: 80, clientHeight: 200 }} />);
    expect(readEdges()).toEqual({ atTop: true, atBottom: true, isScrollable: false });
  });

  it('reports a long list as scrollable and not at the bottom until scrolled there', () => {
    render(
      <EdgeProbe itemCount={20} metrics={{ scrollHeight: 800, clientHeight: 200, scrollTop: 0 }} />,
    );
    expect(readEdges()).toEqual({ atTop: true, atBottom: false, isScrollable: true });

    const scroller = screen.getByTestId('scroll');
    act(() => {
      mockScrollMetrics(scroller, { scrollHeight: 800, clientHeight: 200, scrollTop: 600 });
      scroller.dispatchEvent(new Event('scroll'));
    });
    expect(readEdges()).toEqual({ atTop: false, atBottom: true, isScrollable: true });
  });

  it('recomputes after the list is filtered or the container is resized', () => {
    function FilterProbe() {
      const [filtered, setFiltered] = useState(false);
      const [height, setHeight] = useState(200);
      const metrics = filtered
        ? { scrollHeight: 80, clientHeight: height }
        : { scrollHeight: 800, clientHeight: height };
      return (
        <div>
          <button type="button" onClick={() => setFiltered(true)}>
            Filter
          </button>
          <button type="button" onClick={() => setHeight(900)}>
            Resize
          </button>
          <EdgeProbe itemCount={filtered ? 2 : 20} metrics={metrics} />
        </div>
      );
    }

    render(<FilterProbe />);
    expect(readEdges().isScrollable).toBe(true);

    act(() => {
      screen.getByRole('button', { name: 'Filter' }).click();
    });
    expect(readEdges()).toEqual({ atTop: true, atBottom: true, isScrollable: false });

    act(() => {
      screen.getByRole('button', { name: 'Resize' }).click();
    });
    expect(readEdges().isScrollable).toBe(false);
  });
});
