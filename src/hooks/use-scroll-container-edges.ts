'use client';

import { useSyncExternalStore, type RefObject } from 'react';

export interface ScrollContainerEdges {
  atTop: boolean;
  atBottom: boolean;
  isScrollable: boolean;
}

const EDGE_EPSILON_PX = 1;

const EMPTY_EDGES: ScrollContainerEdges = {
  atTop: true,
  atBottom: true,
  isScrollable: false,
};

/** Measure whether a scroll container is at its start/end and whether it can scroll. */
function readScrollContainerEdges(element: HTMLElement | null): ScrollContainerEdges {
  if (!element) return EMPTY_EDGES;

  const { scrollTop, scrollHeight, clientHeight } = element;
  const isScrollable = scrollHeight - clientHeight > EDGE_EPSILON_PX;
  const atTop = scrollTop <= EDGE_EPSILON_PX;
  const atBottom = !isScrollable || scrollTop + clientHeight >= scrollHeight - EDGE_EPSILON_PX;

  return { atTop, atBottom, isScrollable };
}

function packEdges(edges: ScrollContainerEdges): number {
  return (edges.atTop ? 1 : 0) | (edges.atBottom ? 2 : 0) | (edges.isScrollable ? 4 : 0);
}

function unpackEdges(bits: number): ScrollContainerEdges {
  return {
    atTop: (bits & 1) !== 0,
    atBottom: (bits & 2) !== 0,
    isScrollable: (bits & 4) !== 0,
  };
}

/**
 * Track scroll-edge state for a container. Recomputes on scroll, container
 * resize, and content/child mutations so filtered lists and keyboard resizes
 * update immediately.
 */
export function useScrollContainerEdges(
  containerRef: RefObject<HTMLElement | null>,
): ScrollContainerEdges {
  const bits = useSyncExternalStore(
    (onStoreChange) => {
      const node = containerRef.current;
      if (!node) return () => {};

      const notify = () => {
        onStoreChange();
      };

      node.addEventListener('scroll', notify, { passive: true });

      const resizeObserver =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(notify);
      resizeObserver?.observe(node);
      for (const child of Array.from(node.children)) {
        resizeObserver?.observe(child);
      }

      const mutationObserver =
        typeof MutationObserver === 'undefined'
          ? null
          : new MutationObserver(() => {
              resizeObserver?.disconnect();
              resizeObserver?.observe(node);
              for (const child of Array.from(node.children)) {
                resizeObserver?.observe(child);
              }
              notify();
            });
      mutationObserver?.observe(node, {
        childList: true,
        subtree: true,
        characterData: true,
      });

      return () => {
        node.removeEventListener('scroll', notify);
        resizeObserver?.disconnect();
        mutationObserver?.disconnect();
      };
    },
    () => packEdges(readScrollContainerEdges(containerRef.current)),
    () => packEdges(EMPTY_EDGES),
  );

  return unpackEdges(bits);
}
