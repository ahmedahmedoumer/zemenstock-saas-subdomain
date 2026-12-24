import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tr } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";

export const springy = { damping: 18, stiffness: 220, mass: 0.8 } as const;

/** Fades and lifts its content into place. `index` staggers a list so items arrive one after another. */
export function Appear({
  index = 0,
  style,
  onLayout,
  children,
}: {
  index?: number;
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
  children: ReactNode;
}) {
  return (
    <Animated.View
      style={style}
      onLayout={onLayout}
      entering={FadeInDown.delay(Math.min(index, 10) * 45)
        .duration(320)
        .easing(Easing.out(Easing.cubic))}
    >
      {children}
    </Animated.View>
  );
}

/** A pressable that eases down a little while it is held, so a tap feels like a tap. */
export function PressableScale({
  style,
  contentStyle,
  children,
  onPressIn,
  onPressOut,
  scaleTo = 0.96,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  /** Size and position, on the wrapper that scales. */
  style?: StyleProp<ViewStyle>;
  /** Surface styling such as a shadow, on the pressable itself. */
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
  scaleTo?: number;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[style, animated]}>
      <Pressable
        {...rest}
        style={contentStyle}
        onPressIn={(event) => {
          scale.value = withTiming(scaleTo, { duration: 90 });
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          scale.value = withSpring(1, springy);
          onPressOut?.(event);
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const closeMs = 220;

/**
 * A sheet that springs up from the bottom and slides back down. Drag the handle down to close it.
 * It stays mounted until the closing slide has finished.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  fill = false,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Fill most of the screen, for content that scrolls, instead of wrapping the content. */
  fill?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const colors = useTheme((state) => state.colors);
  const { height: screen } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const sheetHeight = useSharedValue(screen);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.value = 0;
      progress.value = withSpring(1, springy);
      return;
    }
    progress.value = withTiming(0, { duration: closeMs, easing: Easing.in(Easing.cubic) });
    const timer = setTimeout(() => setMounted(false), closeMs + 20);
    return () => clearTimeout(timer);
  }, [visible, drag, progress]);

  const handle = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 4,
        onPanResponderMove: (_event, gesture) => {
          drag.value = Math.max(0, gesture.dy);
        },
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 90 || gesture.vy > 0.9) {
            close.current();
            return;
          }
          drag.value = withSpring(0, springy);
        },
        onPanResponderTerminate: () => {
          drag.value = withSpring(0, springy);
        },
      }),
    [drag],
  );

  const backdrop = useAnimatedStyle(() => ({
    opacity: progress.value * 0.45 * (1 - Math.min(drag.value / Math.max(sheetHeight.value, 1), 1)),
  }));
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * sheetHeight.value + drag.value }],
  }));

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
        <Pressable style={styles.fill} accessibilityLabel={tr("Close")} onPress={onClose} />
        <Animated.View
          onLayout={(event) => {
            sheetHeight.value = event.nativeEvent.layout.height;
          }}
          style={[styles.sheet, { backgroundColor: colors.card }, fill ? { height: Math.round((screen - insets.top) * 0.86) } : null, { paddingBottom: insets.bottom + 12 }, sheet]}
        >
          <View {...handle.panHandlers} style={styles.handleArea}>
            <View style={[styles.handle, { backgroundColor: colors.line }]} />
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { backgroundColor: "#000000" },
  sheet: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowColor: "#1f2a44",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 24,
  },
  handleArea: { alignItems: "center", paddingTop: 10, paddingBottom: 12 },
  handle: { width: 48, height: 6, borderRadius: 3, backgroundColor: "#dfe3ec" },
});
