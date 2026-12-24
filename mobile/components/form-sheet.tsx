import { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { tr } from "@/lib/i18n-text";

export function FormSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1">
        <Pressable className="flex-1 items-center justify-center bg-black/40 px-6" onPress={onClose}>
          <Animated.View entering={FadeInDown.duration(260).easing(Easing.out(Easing.cubic))} style={{ width: "100%", maxHeight: "80%", maxWidth: 560 }}>
            <Pressable className="w-full shrink rounded-3xl bg-card p-4" onPress={() => undefined}>
              <Pressable onPress={onClose} className="mb-3 flex-row items-center justify-between">
                <Text className="text-lg font-semibold text-ink">{title}</Text>
                <Text className="text-base font-semibold text-brand">{tr("Close")}</Text>
              </Pressable>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3">
                {children}
              </ScrollView>
            </Pressable>
          </Animated.View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
