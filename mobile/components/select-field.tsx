import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, Text, TextInput, View } from "react-native";
import { tr } from "@/lib/i18n-text";

export type Choice = { id: string; title: string; subtitle?: string };

export function SelectField({
  label,
  value,
  placeholder,
  options,
  onChange,
  onAdd,
  disabled = false,
  appearance = "field",
  requireQuery = false,
  allowClear = false,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  options: Choice[];
  onChange: (id: string) => void;
  onAdd?: () => void;
  disabled?: boolean;
  appearance?: "field" | "chip";
  requireQuery?: boolean;
  allowClear?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.id === value);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return requireQuery ? [] : options;
    return options.filter((option) => `${option.title} ${option.subtitle ?? ""}`.toLowerCase().includes(needle));
  }, [options, query, requireQuery]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  const trigger = (
    <Pressable
      disabled={disabled}
      onPress={() => setOpen(true)}
      className={`${appearance === "chip" ? "max-w-[150px] flex-row items-center gap-1.5 rounded-full border border-line bg-card px-3 py-2" : "flex-1 rounded-xl border border-line bg-card px-3 py-3"} ${disabled ? "opacity-50" : ""}`}
    >
      {appearance === "chip" ? <Text className="text-sm text-brand">⌂</Text> : null}
      <Text
        numberOfLines={1}
        className={
          appearance === "chip" ? "text-sm font-semibold text-ink" : selected ? "text-base text-ink" : "text-base text-muted"
        }
      >
        {selected?.title ?? placeholder}
      </Text>
    </Pressable>
  );

  return (
    <View className={appearance === "chip" ? "" : "gap-1.5"}>
      {appearance === "field" ? <Text className="text-sm font-medium text-muted">{label}</Text> : null}
      <View className="flex-row items-center gap-2">
        {trigger}
        {onAdd ? (
          <Pressable onPress={onAdd} accessibilityLabel={tr("Add {label}", { label })} className="h-12 w-12 items-center justify-center rounded-xl bg-brand">
            <Text className="text-2xl leading-7 text-white">+</Text>
          </Pressable>
        ) : null}
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <View className="flex-1 justify-end bg-black/40">
          <Pressable style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} onPress={close} />
          <View className="max-h-[70%] w-full max-w-[640px] self-center rounded-t-3xl bg-canvas px-4 pb-8 pt-4">
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-ink">{label}</Text>
              <Pressable onPress={close}>
                <Text className="text-base font-semibold text-brand">{tr("Done")}</Text>
              </Pressable>
            </View>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={tr("Search")}
              placeholderTextColor="#9aa3b5"
              className="mb-3 rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
            />
            {allowClear ? (
              <Pressable
                onPress={() => {
                  onChange("");
                  close();
                }}
                className="mb-2 rounded-2xl bg-card px-4 py-3"
              >
                <Text className="text-base font-semibold text-ink">{tr("All")}</Text>
              </Pressable>
            ) : null}
            <FlatList
              data={visible}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              style={{ flexGrow: 0 }}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onChange(item.id);
                    close();
                  }}
                  className="mb-2 rounded-2xl bg-card px-4 py-3"
                >
                  <Text className="text-base font-semibold text-ink">{item.title}</Text>
                  {item.subtitle ? <Text className="mt-0.5 text-sm text-muted">{item.subtitle}</Text> : null}
                </Pressable>
              )}
              ListEmptyComponent={<Text className="pb-2 text-sm text-muted">{requireQuery && !query.trim() ? tr("Type a name to search.") : tr("Nothing matches.")}</Text>}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}
