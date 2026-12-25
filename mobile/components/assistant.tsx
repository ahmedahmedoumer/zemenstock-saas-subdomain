import * as Haptics from "expo-haptics";
import { SymbolView } from "expo-symbols";
import { ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet, springy } from "@/components/motion";
import { askAssistant } from "@/lib/api";
import { trMessage } from "@/lib/i18n-text";
import { useTheme } from "@/lib/theme";
import { useWide } from "@/lib/use-wide";

const brand = "#7c5cfc";
const size = 48;
const edge = 12;
/** Room kept clear at the bottom for the tab bar. */
const tabBar = 78;
/** The menu beside the page in a wide window, see side-menu.tsx. */
const sideMenu = 236;

const greeting =
  "Hi — I'm your Zemen Stock assistant. Ask me anything about your inventory, sales, purchases, customers, suppliers, or profit. I can answer in Amharic or English.";
const suggestions = ["What is running low?", "What sold today?", "Who owes me money?"];
const voiceSamples = ["What is running low?", "What sold today?", "Which warehouse needs a count?"];

type ChatMessage = { id: string; from: "you" | "assistant"; text: string };

/** A floating assistant button that can be dragged anywhere and settles on the nearest side. */
export function Assistant() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height } = useWindowDimensions();
  const width = useWide() ? windowWidth - sideMenu : windowWidth;
  const [open, setOpen] = useState(false);
  const bounds = useMemo(
    () => ({
      left: edge,
      right: Math.max(edge, width - size - edge),
      top: insets.top + edge,
      bottom: Math.max(insets.top + edge, height - insets.bottom - tabBar - size - edge),
    }),
    [height, insets.bottom, insets.top, width],
  );
  const x = useSharedValue(bounds.right);
  const y = useSharedValue(Math.max(bounds.top, bounds.bottom - 76));
  const pressed = useSharedValue(0);
  const shown = useSharedValue(1);
  const origin = useRef({ x: 0, y: 0 });
  const side = useRef<"left" | "right">("right");
  const limits = useRef(bounds);

  useEffect(() => {
    // Keep the button on screen when the window changes, for example after a rotation.
    limits.current = bounds;
    x.value = withSpring(side.current === "left" ? bounds.left : bounds.right, springy);
    y.value = withSpring(Math.min(Math.max(y.value, bounds.top), bounds.bottom), springy);
  }, [bounds, x, y]);

  useEffect(() => {
    shown.value = withTiming(open ? 0 : 1, { duration: 180 });
  }, [open, shown]);

  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          origin.current = { x: x.value, y: y.value };
          pressed.value = withTiming(1, { duration: 120 });
        },
        onPanResponderMove: (_event, gesture) => {
          const area = limits.current;
          x.value = Math.min(Math.max(origin.current.x + gesture.dx, area.left), area.right);
          y.value = Math.min(Math.max(origin.current.y + gesture.dy, area.top), area.bottom);
        },
        onPanResponderRelease: (_event, gesture) => {
          const area = limits.current;
          pressed.value = withSpring(0, springy);
          if (Math.abs(gesture.dx) < 6 && Math.abs(gesture.dy) < 6) {
            x.value = origin.current.x;
            y.value = origin.current.y;
            setOpen(true);
            return;
          }
          side.current = x.value + size / 2 < (area.left + area.right + size) / 2 ? "left" : "right";
          x.value = withSpring(side.current === "left" ? area.left : area.right, springy);
        },
        onPanResponderTerminate: () => {
          const area = limits.current;
          pressed.value = withSpring(0, springy);
          x.value = withSpring(side.current === "left" ? area.left : area.right, springy);
        },
      }),
    [pressed, x, y],
  );

  const button = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: (1 + pressed.value * 0.1) * (0.6 + shown.value * 0.4) }],
  }));

  return (
    <>
      <Animated.View
        {...drag.panHandlers}
        pointerEvents={open ? "none" : "auto"}
        accessible
        accessibilityRole="button"
        accessibilityLabel="AI assistant. Drag to move."
        style={[styles.button, button]}
      >
        <SymbolView name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }} tintColor="#ffffff" size={22} />
      </Animated.View>
      <AssistantSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function AssistantSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useTheme((state) => state.colors);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: "greeting", from: "assistant", text: greeting }]);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const gone = useRef(false);
  const voiceTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clock = useRef<ReturnType<typeof setInterval> | null>(null);
  const session = useRef(0);
  const sampleIndex = useRef(0);
  const listeningNow = useRef(false);
  listeningNow.current = listening;

  function clearVoice() {
    for (const id of voiceTimers.current) clearTimeout(id);
    voiceTimers.current = [];
    if (clock.current) clearInterval(clock.current);
    clock.current = null;
  }

  function stopVoice() {
    session.current += 1;
    clearVoice();
    setListening(false);
    setElapsed(0);
    setDraft("");
  }

  useEffect(
    () => () => {
      gone.current = true;
      session.current += 1;
      clearVoice();
    },
    [],
  );

  useEffect(() => {
    if (visible) return;
    session.current += 1;
    clearVoice();
    if (listeningNow.current) setDraft("");
    setListening(false);
    setElapsed(0);
  }, [visible]);

  async function post(question: string) {
    const stamp = Date.now();
    setMessages((current) => [...current, { id: `${stamp}-you`, from: "you", text: question }]);
    setDraft("");
    setTyping(true);
    const answer = await askAssistant(question).then(
      ({ reply }) => reply,
      (error: Error) => trMessage(error.message),
    );
    if (gone.current) return;
    setMessages((current) => [...current, { id: `${stamp}-ai`, from: "assistant", text: answer }]);
    setTyping(false);
  }

  function send(text: string) {
    const question = text.trim();
    if (!question || typing || listening) return;
    void post(question);
  }

  function later(ms: number, run: () => void) {
    const id = setTimeout(run, ms);
    voiceTimers.current.push(id);
  }

  function speak() {
    if (typing) return;
    if (listening) {
      stopVoice();
      return;
    }
    const phrase = voiceSamples[sampleIndex.current % voiceSamples.length] ?? voiceSamples[0];
    sampleIndex.current += 1;
    const id = session.current + 1;
    session.current = id;
    clearVoice();
    setListening(true);
    setElapsed(0);
    setDraft("");
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    const started = Date.now();
    clock.current = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 200);
    const words = phrase.split(" ");
    let at = 680;
    words.forEach((word, index) => {
      at += 150 + Math.min(word.length, 14) * 42;
      const partial = words.slice(0, index + 1).join(" ");
      later(at, () => {
        if (session.current !== id) return;
        setDraft(partial);
      });
    });
    later(at + 720, () => {
      if (session.current !== id) return;
      clearVoice();
      setListening(false);
      setElapsed(0);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      void post(phrase);
    });
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} fill>
      <View className="flex-row items-center gap-3 px-4 pb-3">
        <View style={{ backgroundColor: brand }} className="h-11 w-11 items-center justify-center rounded-full">
          <SymbolView name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }} tintColor="#ffffff" size={22} />
        </View>
        <View className="flex-1">
          <Text className="text-lg font-bold text-ink">Zemen Stock assistant</Text>
          <Text className="text-xs text-muted">Powered by Gemini · read-only</Text>
        </View>
        <Pressable accessibilityLabel="Close assistant" onPress={onClose} hitSlop={10} className="h-9 w-9 items-center justify-center rounded-full bg-canvas active:opacity-70">
          <SymbolView name={{ ios: "xmark", android: "close", web: "close" }} tintColor="#243041" size={18} />
        </Pressable>
      </View>
      <View className="h-px bg-line" />
      <ScrollView
        ref={list}
        className="flex-1"
        contentContainerClassName="gap-2.5 px-4 py-4"
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((message) => (
          <Animated.View key={message.id} entering={FadeInUp.duration(260).easing(Easing.out(Easing.cubic))} style={message.from === "you" ? styles.mine : styles.theirs}>
            <View className={`rounded-2xl px-3.5 py-2.5 ${message.from === "you" ? "rounded-br-md bg-tint" : "rounded-bl-md bg-card"}`}>
              <Text className="text-[15px] leading-[22px] text-ink">{message.text}</Text>
            </View>
          </Animated.View>
        ))}
        {typing ? (
          <Animated.View entering={FadeInUp.duration(200)} style={styles.theirs}>
            <View className="flex-row items-center gap-1.5 rounded-2xl rounded-bl-md bg-card px-4 py-3.5">
              <TypingDot delay={0} />
              <TypingDot delay={150} />
              <TypingDot delay={300} />
            </View>
          </Animated.View>
        ) : null}
        {messages.length === 1 && !typing && !listening ? (
          <View className="mt-1 flex-row flex-wrap gap-2">
            {suggestions.map((item) => (
              <Pressable key={item} onPress={() => send(item)} className="rounded-full border border-line bg-card px-3.5 py-2 active:opacity-70">
                <Text style={{ color: brand }} className="text-[13px] font-semibold">
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      {listening ? (
        <View className="mx-4 mt-2 rounded-3xl bg-tint px-4 pb-4 pt-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <View className="h-2 w-2 rounded-full bg-[#d93025]" />
              <Text className="text-xs font-semibold text-[#d93025]">Listening</Text>
            </View>
            <Text className="text-xs font-semibold text-muted">{formatClock(elapsed)}</Text>
          </View>
          <View className="mt-3 h-9 flex-row items-center justify-center" style={{ gap: 3 }}>
            {waveBars.map((bar) => (
              <WaveBar key={bar} index={bar} />
            ))}
          </View>
          <View className="mt-3 min-h-11 flex-row flex-wrap items-center justify-center">
            <Text className={`text-center text-[17px] leading-6 ${draft ? "font-medium text-ink" : "text-muted"}`}>
              {draft || "Say something about your stock"}
            </Text>
            {draft ? <Caret /> : null}
          </View>
          <View className="mt-2 items-center">
            <Pressable accessibilityLabel="Stop listening" onPress={stopVoice} className="h-16 w-16 items-center justify-center">
              <PulseRing delay={0} />
              <PulseRing delay={460} />
              <View className="h-14 w-14 items-center justify-center rounded-full bg-[#d93025]">
                <View className="h-4 w-4 rounded-[4px] bg-card" />
              </View>
            </Pressable>
            <Text className="text-xs text-muted">Tap to stop</Text>
          </View>
        </View>
      ) : (
        <View className="flex-row items-end gap-2 px-4 pt-2">
          <Pressable
            accessibilityLabel="Ask by voice"
            disabled={typing}
            onPress={speak}
            style={{ backgroundColor: colors.card, opacity: typing ? 0.45 : 1 }}
            className="h-12 w-12 items-center justify-center rounded-full active:opacity-80"
          >
            <SymbolView name={{ ios: "mic.fill", android: "mic", web: "mic" }} tintColor={brand} size={22} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask about your stock..."
            placeholderTextColor="#9aa3b5"
            multiline
            className="max-h-28 min-h-12 flex-1 rounded-2xl border border-line bg-card px-4 py-3 text-[15px] text-ink"
          />
          <Pressable
            accessibilityLabel="Send"
            disabled={!draft.trim() || typing}
            onPress={() => send(draft)}
            style={{ backgroundColor: brand, opacity: !draft.trim() || typing ? 0.45 : 1 }}
            className="h-12 w-12 items-center justify-center rounded-full active:opacity-80"
          >
            <SymbolView name={{ ios: "arrow.up", android: "arrow_upward", web: "arrow_upward" }} tintColor="#ffffff" size={22} />
          </Pressable>
        </View>
      )}
    </BottomSheet>
  );
}

const waveBars = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

function formatClock(seconds: number) {
  const whole = Math.max(0, seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function WaveBar({ index }: { index: number }) {
  const scale = useSharedValue(0.35);
  useEffect(() => {
    const duration = 260 + (index % 5) * 80;
    scale.value = withDelay(
      index * 28,
      withRepeat(
        withSequence(
          withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.28, { duration, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      ),
    );
  }, [index, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.value }] }));
  return <Animated.View style={[styles.bar, style]} />;
}

function PulseRing({ delay }: { delay: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.cubic) }), -1, false));
  }, [delay, progress]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.4 * (1 - progress.value),
    transform: [{ scale: 1 + progress.value * 0.7 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

function Caret() {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withSequence(withTiming(0, { duration: 480 }), withTiming(1, { duration: 480 })), -1);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.Text style={[{ color: brand, fontSize: 17, lineHeight: 24 }, style]}>▍</Animated.Text>;
}

function TypingDot({ delay }: { delay: number }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })), -1));
  }, [delay, lift]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + lift.value * 0.65, transform: [{ translateY: -3 * lift.value }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    left: 0,
    top: 0,
    width: size,
    height: size,
    borderRadius: size / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: brand,
    shadowColor: brand,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    zIndex: 30,
  },
  mine: { alignSelf: "flex-end", maxWidth: "88%" },
  theirs: { alignSelf: "flex-start", maxWidth: "88%" },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: "#80868b" },
  bar: { width: 3, height: 28, borderRadius: 2, backgroundColor: brand },
  ring: {
    position: "absolute",
    width: 56,
    height: 56,
    left: 4,
    top: 4,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: "#d93025",
  },
});
