import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable } from "react-native";
import { tr } from "@/lib/i18n-text";

/** Clears nested More screens and returns to the main More options. */
export function MoreBackButton() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("Back to More")}
      hitSlop={10}
      onPress={() => router.replace("/more" as never)}
      className="mr-1 h-10 w-10 items-center justify-center"
    >
      <SymbolView
        name={{ ios: "chevron.left", android: "arrow_back", web: "arrow_back" }}
        tintColor="#243041"
        size={22}
      />
    </Pressable>
  );
}
