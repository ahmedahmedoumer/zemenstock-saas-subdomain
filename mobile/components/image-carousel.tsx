import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { ComponentRef, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { tr } from "@/lib/i18n-text";

const autoMs = 3500;

/**
 * Pictures shown one at a time. Swipe to move between them; with more than one picture the
 * carousel also moves on by itself, and the dots show which picture is in view.
 */
export function ImageCarousel({ images, height = 260 }: { images: string[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const count = images.length;
  const current = Math.min(index, Math.max(count - 1, 0));
  const shown = useRef(current);

  useEffect(() => {
    shown.current = current;
  }, [current]);

  useEffect(() => {
    if (count < 2 || !width || touching) return;
    const timer = setInterval(() => {
      const next = (shown.current + 1) % count;
      shown.current = next;
      setIndex(next);
      scroller.current?.scrollTo({ x: next * width, animated: true });
    }, autoMs);
    return () => clearInterval(timer);
  }, [count, touching, width]);

  function show(next: number) {
    shown.current = next;
    setIndex(next);
    scroller.current?.scrollTo({ x: next * width, animated: true });
  }

  /** Follows the picture in view while it is swiped, on every platform. */
  function follow(offset: number) {
    const next = Math.min(Math.max(Math.round(offset / width), 0), count - 1);
    if (next === shown.current) return;
    shown.current = next;
    setIndex(next);
  }

  if (count === 0) {
    return (
      <View style={{ height: 180 }} className="items-center justify-center rounded-3xl bg-card">
        <SymbolView name={{ ios: "photo", android: "image", web: "image" }} tintColor="#c5cbd8" size={44} />
        <Text className="mt-2 text-sm text-muted">{tr("No picture yet")}</Text>
      </View>
    );
  }

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }} className="overflow-hidden rounded-3xl bg-card">
      {width ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => setTouching(true)}
          onScrollEndDrag={() => setTouching(false)}
          onScroll={(event) => follow(event.nativeEvent.contentOffset.x)}
          onMomentumScrollEnd={(event) => {
            setTouching(false);
            follow(event.nativeEvent.contentOffset.x);
          }}
        >
          {images.map((uri, position) => (
            <Image
              key={`${uri}-${position}`}
              source={{ uri }}
              style={{ width, height }}
              contentFit="cover"
              transition={250}
              accessibilityLabel={tr("Picture {position} of {count}", { position: position + 1, count })}
            />
          ))}
        </ScrollView>
      ) : null}
      {count > 1 ? (
        <>
          <View className="absolute right-3 top-3 rounded-full bg-black/55 px-2.5 py-1">
            <Text className="text-xs font-semibold text-white">
              {current + 1}/{count}
            </Text>
          </View>
          <View pointerEvents="box-none" className="absolute bottom-3 left-0 right-0 items-center">
            <View className="flex-row items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1.5">
              {images.map((uri, position) => (
                <Pressable key={`${uri}-${position}`} hitSlop={8} accessibilityLabel={tr("Show picture {position}", { position: position + 1 })} onPress={() => show(position)}>
                  <Dot active={position === current} />
                </Pressable>
              ))}
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(active ? 1 : 0, { duration: 220 });
  }, [active, on]);
  const style = useAnimatedStyle(() => ({ width: 7 + 13 * on.value, opacity: 0.55 + 0.45 * on.value }));
  return <Animated.View style={[{ height: 7, borderRadius: 4, backgroundColor: "#ffffff" }, style]} />;
}
