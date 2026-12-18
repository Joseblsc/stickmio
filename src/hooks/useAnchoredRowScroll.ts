import {useCallback, useEffect, useRef, useState} from 'react';
import {LayoutChangeEvent, ScrollView} from 'react-native';
import {
  computeRowScrollOffset,
  computeScrollPaddingBottom,
} from '../utils/rowScroll';

interface UseAnchoredRowScrollOptions {
  /** Top padding inside ScrollView contentContainerStyle so the focused row sits cleanly below the top strip. */
  topInset: number;
  /** Fallback viewport height before onLayout fires. */
  defaultViewportHeight: number;
  /** Expected height of a single row section (used for trailing paddingBottom). */
  estimatedRowHeight: number;
  /** Minimum bottom padding so the list always has comfortable breathing room. */
  minPaddingBottom: number;
}

interface RowMetric {
  y: number;
  height: number;
}

/**
 * Manages smooth, anchored vertical scrolling for TV horizontal-row screens.
 * Whenever focus enters a different row, the ScrollView smoothly animates that
 * row into the exact same vertical anchor position as the first row.
 */
export function useAnchoredRowScroll({
  topInset,
  defaultViewportHeight,
  estimatedRowHeight,
  minPaddingBottom,
}: UseAnchoredRowScrollOptions) {
  const scrollViewRef = useRef<ScrollView | null>(null);
  const rowMetricsRef = useRef<Record<string, RowMetric>>({});
  const activeRowKeyRef = useRef<string | null>(null);
  const pendingRafRef = useRef<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(defaultViewportHeight);
  const [measuredRowHeight, setMeasuredRowHeight] =
    useState(estimatedRowHeight);

  const cancelPendingScroll = useCallback(() => {
    if (pendingRafRef.current !== null) {
      cancelAnimationFrame(pendingRafRef.current);
      pendingRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingScroll();
    };
  }, [cancelPendingScroll]);

  const onViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    if (nextHeight > 0) {
      setViewportHeight((prev) =>
        Math.abs(prev - nextHeight) > 2 ? nextHeight : prev,
      );
    }
  }, []);

  const registerRowLayout = useCallback(
    (rowKey: string, y: number, height: number) => {
      rowMetricsRef.current[rowKey] = {y, height};
      if (height > 0) {
        setMeasuredRowHeight((prev) =>
          Math.abs(prev - height) > 4 ? height : prev,
        );
      }
    },
    [],
  );

  const scrollToRow = useCallback(
    (rowKey: string, animated = true) => {
      if (activeRowKeyRef.current === rowKey) {
        return;
      }
      activeRowKeyRef.current = rowKey;

      const metric = rowMetricsRef.current[rowKey];
      if (!metric) {
        return;
      }
      const targetY = computeRowScrollOffset(metric.y, topInset);

      cancelPendingScroll();
      pendingRafRef.current = requestAnimationFrame(() => {
        pendingRafRef.current = null;
        scrollViewRef.current?.scrollTo({y: targetY, animated});
      });
    },
    [cancelPendingScroll, topInset],
  );

  const resetScroll = useCallback(
    (animated = false) => {
      cancelPendingScroll();
      activeRowKeyRef.current = null;
      scrollViewRef.current?.scrollTo({y: 0, animated});
    },
    [cancelPendingScroll],
  );

  const clearActiveRow = useCallback((): boolean => {
    const hadActiveRow = activeRowKeyRef.current !== null;
    activeRowKeyRef.current = null;
    return hadActiveRow;
  }, []);

  const paddingBottom = computeScrollPaddingBottom(
    viewportHeight,
    measuredRowHeight,
    minPaddingBottom,
  );

  return {
    scrollViewRef,
    paddingBottom,
    onViewportLayout,
    registerRowLayout,
    scrollToRow,
    resetScroll,
    clearActiveRow,
  };
}
