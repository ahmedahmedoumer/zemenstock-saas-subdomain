import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { withRecordModule } from "@/components/module-gate";
import { MoreBackButton } from "@/components/more-back";
import { RecordCreate } from "@/components/record-create";
import { tr } from "@/lib/i18n-text";

const titles: Record<string, string> = {
  adjustments: "New adjustment",
  quotations: "New quotation",
  transfers: "New transfer",
  "sale-returns": "New sales return",
  "purchase-returns": "New purchase return",
};

function NewRecordScreen() {
  const params = useLocalSearchParams<{ kind: string }>();
  const kind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const router = useRouter();
  const navigation = useNavigation();

  const leave = useCallback(() => {
    router.replace("/more" as never);
  }, [router]);

  useEffect(() => {
    navigation.setOptions({
      title: tr(titles[kind ?? ""] ?? "New"),
      headerLeft: () => <MoreBackButton />,
    });
  }, [kind, navigation]);

  if (!kind) return null;
  return <RecordCreate kind={kind} onDone={leave} />;
}

export default withRecordModule(NewRecordScreen);
