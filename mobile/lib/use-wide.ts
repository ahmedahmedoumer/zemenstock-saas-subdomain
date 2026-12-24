import { useWindowDimensions } from "react-native";

/** A desktop window or a large tablet: the menu stands at the side and lists can be tables. */
export function useWide() {
  return useWindowDimensions().width >= 900;
}
