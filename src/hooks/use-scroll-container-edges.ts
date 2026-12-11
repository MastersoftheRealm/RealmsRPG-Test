'use client';

import { useEffect, useState, type RefObject } from 'react';

export type ScrollContainerEdges = {
  /** `scrollHeight` exceeds visible client area */
  hasOverflow: boolean;
  /** User has scrolled away from the top (content hidden above) */
  scrolledFromTop: boolean;
  /** Scroll position is at or near the bottom */
  scrolledFromBottom: boolean;
};

const EDGE_EPSILON_PX = 1;

function measureEdges(el: HTMLElement): ScrollContainerEdges {
  const hasOverflow = el.scrollHeight > el.clientHeight + EDGE_EPSILON_PX;
  const scrolledFromTop = el.scrollTop > EDGE_EPSILON_PX;
  const scrolledFromBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - EDGE_EPSILON_PX;
  return { hasOverflow, scrolledFromTop, scrolledFromBottom };
}

/**
 * Tracks overflow and scroll position for a modal/drawer body scroller.
 * Use to show footer/header separators only when content is clipped (Primer / Marigold dialog pattern).
 */
export function useScrollContainerEdges(
  ref: RefObject<HTMLElement | null>,
  enabled = true,
): ScrollContainerEdges {
  const [edges, setEdges] = useState<ScrollContainerEdges>({
    hasOverflow: false,
    scrolledFromTop: false,
    scrolledFromBottom: true,
  });

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    const update = () => setEdges(measureEdges(el));
    update();

    el.addEventListener('scroll', update, { passive: true });
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);

    return () => {
      el.removeEventListener('scroll', update);
      resizeObserver.disconnect();
    };
  }, [ref, enabled]);

  return edges;
}

/** Footer hairline when the list scrolls and content sits under the pinned chrome. */
export function scrollPinnedFooterDivider(edges: ScrollContainerEdges): boolean {
  return edges.hasOverflow && !edges.scrolledFromBottom;
}
