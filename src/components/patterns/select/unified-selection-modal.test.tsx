/** @vitest-environment happy-dom */
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnifiedSelectionModal } from './unified-selection-modal';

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

function listScroller() {
  const list = document.querySelector('.min-h-0.flex-1.overflow-y-auto');
  if (!(list instanceof HTMLElement)) {
    throw new Error('selection list scroller missing');
  }
  return list;
}

function footerDivider() {
  return document.querySelector('[data-scroll-divider]');
}

const items = Array.from({ length: 12 }, (_, index) => ({
  id: String(index + 1),
  name: `Feat ${index + 1}`,
}));

describe('UnifiedSelectionModal footer hairline', () => {
  it('hides the hairline when the list is short', () => {
    render(
      <UnifiedSelectionModal
        isOpen
        onClose={() => {}}
        onConfirm={() => {}}
        title="Add feats"
        itemLabel="feat"
        items={items.slice(0, 2)}
      />,
    );

    act(() => {
      mockScrollMetrics(listScroller(), { scrollHeight: 80, clientHeight: 240 });
      listScroller().dispatchEvent(new Event('scroll'));
    });

    expect(footerDivider()?.getAttribute('data-scroll-divider')).toBe('hidden');
  });

  it('shows the hairline on a long list until it is scrolled to the bottom', () => {
    render(
      <UnifiedSelectionModal
        isOpen
        onClose={() => {}}
        onConfirm={() => {}}
        title="Add feats"
        itemLabel="feat"
        items={items}
      />,
    );

    act(() => {
      mockScrollMetrics(listScroller(), { scrollHeight: 800, clientHeight: 200, scrollTop: 0 });
      listScroller().dispatchEvent(new Event('scroll'));
    });
    expect(footerDivider()?.getAttribute('data-scroll-divider')).toBe('visible');

    act(() => {
      mockScrollMetrics(listScroller(), { scrollHeight: 800, clientHeight: 200, scrollTop: 600 });
      listScroller().dispatchEvent(new Event('scroll'));
    });
    expect(footerDivider()?.getAttribute('data-scroll-divider')).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});
