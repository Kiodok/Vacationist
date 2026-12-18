import { ScrollView as RNScrollView } from 'react-native';
import type { ScrollViewInstance, ScrollViewProps } from 'react-native';
import type { ComponentType, Ref } from 'react';

type NWScrollViewProps = ScrollViewProps & {
  contentContainerClassName?: string;
  indicatorClassName?: string;
  ref?: Ref<ScrollViewInstance>;
};

// NativeWind applies contentContainerClassName/indicatorClassName at runtime via CSS interop,
// but the type augmentation doesn't propagate through this project's TS resolution chain.
// This re-export closes the type gap without changing runtime behavior.
export const ScrollView: ComponentType<NWScrollViewProps> = RNScrollView as unknown as ComponentType<NWScrollViewProps>;

// Export the instance type so `useRef<ScrollView>` works identically to the RN import.
export type ScrollView = ScrollViewInstance;
