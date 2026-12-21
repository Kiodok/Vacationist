import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import { ThemedIcon, useResolvedTheme, useThemeColors } from '@vacationist/ui';
import {
  computeHorizontalScrollState,
  computeNextHorizontalScrollOffset,
} from '../utils/roadmapHelpers';

interface RoadmapVersionFilterBarProps {
  versions: string[];
  selectedVersion: string | null;
  onSelectVersion: (version: string | null) => void;
  allVersionsLabel: string;
  formatVersionLabel: (version: string) => string;
  scrollLeftLabel: string;
  scrollRightLabel: string;
}

interface WebScrollableElement {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  addEventListener: (
    type: 'wheel',
    listener: (e: WheelEvent) => void,
    options?: AddEventListenerOptions,
  ) => void;
  removeEventListener: (
    type: 'wheel',
    listener: (e: WheelEvent) => void,
  ) => void;
}

interface ScrollViewWithWebNode {
  getScrollableNode?: () => unknown;
}

interface WebFadeStyle extends ViewStyle {
  backgroundImage?: string;
}

function getWebScrollNode(ref: ScrollViewInstance | null): WebScrollableElement | null {
  if (Platform.OS !== 'web' || !ref) return null;
  const candidate = (ref as unknown as ScrollViewWithWebNode).getScrollableNode?.();
  if (!candidate || typeof candidate !== 'object') return null;
  const el = candidate as Partial<WebScrollableElement>;
  if (
    typeof el.scrollLeft !== 'number' ||
    typeof el.clientWidth !== 'number' ||
    typeof el.scrollWidth !== 'number' ||
    typeof el.addEventListener !== 'function' ||
    typeof el.removeEventListener !== 'function'
  ) {
    return null;
  }
  return el as WebScrollableElement;
}

export function RoadmapVersionFilterBar({
  versions,
  selectedVersion,
  onSelectVersion,
  allVersionsLabel,
  formatVersionLabel,
  scrollLeftLabel,
  scrollRightLabel,
}: RoadmapVersionFilterBarProps) {
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const metricsRef = useRef({ scrollLeft: 0, clientWidth: 0, scrollWidth: 0 });
  const [scrollState, setScrollState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  const applyScrollState = useCallback(
    (scrollLeft: number, clientWidth: number, scrollWidth: number) => {
      metricsRef.current = { scrollLeft, clientWidth, scrollWidth };
      const next = computeHorizontalScrollState(scrollLeft, clientWidth, scrollWidth);
      setScrollState((prev) =>
        prev.canScrollLeft === next.canScrollLeft &&
        prev.canScrollRight === next.canScrollRight
          ? prev
          : next,
      );
    },
    [],
  );

  const syncScrollStateFromDom = useCallback(() => {
    const node = getWebScrollNode(scrollViewRef.current);
    if (!node) return;
    applyScrollState(node.scrollLeft, node.clientWidth, node.scrollWidth);
  }, [applyScrollState]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const rafId = requestAnimationFrame(() => {
      syncScrollStateFromDom();
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [versions, syncScrollStateFromDom]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = getWebScrollNode(scrollViewRef.current);
    if (!node) return;

    const handleWheel = (e: WheelEvent) => {
      if (node.scrollWidth <= node.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        const canMoveRight = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
        const canMoveLeft = node.scrollLeft > 1;
        if ((e.deltaY > 0 && canMoveRight) || (e.deltaY < 0 && canMoveLeft)) {
          e.preventDefault();
          node.scrollLeft += e.deltaY;
          applyScrollState(node.scrollLeft, node.clientWidth, node.scrollWidth);
        }
      }
    };

    node.addEventListener('wheel', handleWheel, { passive: false });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        applyScrollState(node.scrollLeft, node.clientWidth, node.scrollWidth);
      });
      observer.observe(node as unknown as Element);
    }

    return () => {
      node.removeEventListener('wheel', handleWheel);
      observer?.disconnect();
    };
  }, [applyScrollState]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      applyScrollState(contentOffset.x, layoutMeasurement.width, contentSize.width);
    },
    [applyScrollState],
  );

  const handleLayout = useCallback(() => {
    syncScrollStateFromDom();
  }, [syncScrollStateFromDom]);

  const handleContentSizeChange = useCallback(
    (contentWidth: number) => {
      const node = getWebScrollNode(scrollViewRef.current);
      if (node) {
        applyScrollState(node.scrollLeft, node.clientWidth, node.scrollWidth);
      } else {
        const { scrollLeft, clientWidth } = metricsRef.current;
        applyScrollState(scrollLeft, clientWidth, contentWidth);
      }
    },
    [applyScrollState],
  );

  const handleStepScroll = useCallback(
    (direction: 'left' | 'right') => {
      const node = getWebScrollNode(scrollViewRef.current);
      const scrollLeft = node ? node.scrollLeft : metricsRef.current.scrollLeft;
      const clientWidth = node ? node.clientWidth : metricsRef.current.clientWidth;
      const scrollWidth = node ? node.scrollWidth : metricsRef.current.scrollWidth;
      const nextLeft = computeNextHorizontalScrollOffset(
        scrollLeft,
        clientWidth,
        scrollWidth,
        direction,
      );
      // react-native-web overwrites DOM node.scrollTo with RN's { x, y, animated }
      // signature, so calling node.scrollTo({ left }) leaves x undefined (scrolls to 0).
      // Use the ScrollView ref method, which delegates to native node.scroll({ left, behavior }).
      scrollViewRef.current?.scrollTo({ x: nextLeft, y: 0, animated: true });
    },
    [],
  );

  const leftFadeStyle: WebFadeStyle = {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 56,
    justifyContent: 'center',
    alignItems: 'flex-start',
    zIndex: 2,
    ...(Platform.OS === 'web'
      ? { backgroundImage: `linear-gradient(to right, ${tc.background} 55%, transparent)` }
      : {}),
  };

  const rightFadeStyle: WebFadeStyle = {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 56,
    justifyContent: 'center',
    alignItems: 'flex-end',
    zIndex: 2,
    ...(Platform.OS === 'web'
      ? { backgroundImage: `linear-gradient(to left, ${tc.background} 55%, transparent)` }
      : {}),
  };

  const arrowButtonStyle: ViewStyle = {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tc.surface,
    borderColor: tc.border,
    borderWidth: isColorful ? 1.5 : 1,
    ...(Platform.OS === 'web' ? { boxShadow: '0 2px 6px rgba(0,0,0,0.18)' } : {}),
  };

  return (
    <View style={{ position: 'relative', justifyContent: 'center' }}>
      <ScrollView
        ref={scrollViewRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onLayout={handleLayout}
        onContentSizeChange={handleContentSizeChange}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 8, alignItems: 'center' }}
      >
        <Pressable
          onPress={() => onSelectVersion(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedVersion === null }}
          className="px-md py-xs rounded-full"
          style={{
            backgroundColor: selectedVersion === null ? tc.primary : tc.surface,
            borderColor: selectedVersion === null ? tc.primary : tc.border,
            borderWidth: 1,
          }}
        >
          <Text
            className="text-body-small font-semibold"
            style={{
              color:
                selectedVersion === null
                  ? (isColorful ? tc.surface : '#FFFFFF')
                  : tc.textPrimary,
            }}
          >
            {allVersionsLabel}
          </Text>
        </Pressable>

        {versions.map((ver) => {
          const active = selectedVersion === ver;
          return (
            <Pressable
              key={ver}
              onPress={() => onSelectVersion(active ? null : ver)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className="px-md py-xs rounded-full"
              style={{
                backgroundColor: active ? tc.primary : tc.surface,
                borderColor: active ? tc.primary : tc.border,
                borderWidth: 1,
              }}
            >
              <Text
                className="text-body-small font-semibold"
                style={{
                  color: active
                    ? (isColorful ? tc.surface : '#FFFFFF')
                    : tc.textPrimary,
                }}
              >
                {formatVersionLabel(ver)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {scrollState.canScrollLeft && (
        <View pointerEvents="none" style={leftFadeStyle}>
          <View pointerEvents="auto">
            <Pressable
              onPress={() => handleStepScroll('left')}
              accessibilityRole="button"
              accessibilityLabel={scrollLeftLabel}
              hitSlop={6}
              style={({ pressed }) => [
                arrowButtonStyle,
                pressed ? { opacity: 0.75 } : undefined,
              ]}
            >
              <ThemedIcon name="chevron-back" size={16} color={tc.textPrimary} />
            </Pressable>
          </View>
        </View>
      )}

      {scrollState.canScrollRight && (
        <View pointerEvents="none" style={rightFadeStyle}>
          <View pointerEvents="auto">
            <Pressable
              onPress={() => handleStepScroll('right')}
              accessibilityRole="button"
              accessibilityLabel={scrollRightLabel}
              hitSlop={6}
              style={({ pressed }) => [
                arrowButtonStyle,
                pressed ? { opacity: 0.75 } : undefined,
              ]}
            >
              <ThemedIcon name="chevron-forward" size={16} color={tc.textPrimary} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
