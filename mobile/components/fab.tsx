import { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { tr } from "@/lib/i18n-text";

export function Fab({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={tr("Create")} className="h-12 w-12 items-center justify-center rounded-full bg-brand" style={{ elevation: 4 }}>
      <Text className="text-3xl leading-8 text-white">+</Text>
    </Pressable>
  );
}

export function ActionBar({ children, bottom = 80 }: { children: ReactNode; bottom?: number }) {
  return (
    <View pointerEvents="box-none" className="absolute right-4 z-20" style={{ bottom }}>
      {children}
    </View>
  );
}
