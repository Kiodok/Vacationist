import { createContext, type ReactNode } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useResolvedTheme, useThemeColors } from '@vacationist/ui';

/**
 * Web build: swipe-to-dismiss is native-only (Tech Lead decision, 2026-09-10).
 * This renders the exact same DOM the sheets had before — `flex-1 justify-end`
 * container, tap-to-close scrim, panel — minus any gesture. Keeps
 * react-native-gesture-handler out of the web bundle entirely.
 */

// Kept type-compatible with the native file's export; always null here.
export const SheetPanGestureContext = createContext<unknown | null>(null);

interface SwipeToDismissProps {
  onDismiss: () => void;
  /** Native-only (no drag gesture on web to guard) — accepted so callers can spread the same
   * `swipeProps` from `useDiscardGuard` on both platforms without a Platform branch. Ignored here;
   * the backdrop tap below already routes through `onDismiss`, which has no animation to get stuck in. */
  dismissGuard?: unknown;
  /** Native-only, see `dismissGuard`. */
  onDismissBlocked?: () => void;
  className?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

export function SwipeToDismiss({ onDismiss, className, style, children }: SwipeToDismissProps) {
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const isLight = theme === 'light';
  const themeColors = useThemeColors();
  const scrimColor = theme === 'dark' ? 'rgba(0, 0, 0, 0.72)' : 'rgba(0, 0, 0, 0.45)';
  return (
    <View className="flex-1 justify-end">
      <Pressable className="absolute inset-0" style={{ backgroundColor: scrimColor }} onPress={onDismiss} />
      <View
        className={className}
        style={[
          style,
          isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : null,
          isLight ? { borderTopWidth: 1, borderTopColor: themeColors.border, ...(Platform.OS === 'web' ? { boxShadow: '0 -4px 20px rgba(0,0,0,0.12)' } : {}) } : null,
        ]}
      >
        {children}
      </View>
    </View>
  );
}
