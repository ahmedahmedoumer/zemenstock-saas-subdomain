import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { createExpenseCategory, deleteExpenseCategory } from "@/lib/api";
import { tr, trMessage } from "@/lib/i18n-text";
import { queryKeys, useExpenseCategories } from "@/lib/queries";

function ExpenseCategoriesScreen() {
  const categories = useExpenseCategories();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: createExpenseCategory,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.expenseCategories });
      setOpen(false);
      setName("");
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: deleteExpenseCategory,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.expenseCategories });
    },
    onError: (cause: Error) => Alert.alert(tr("Could not delete"), trMessage(cause.message)),
  });

  if (categories.isPending) return <Loading />;
  if (categories.isError) return <Message title={tr("Could not load categories")} detail={categories.error.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4 pb-24">
        {(categories.data ?? []).length === 0 ? <Text className="text-sm text-muted">{tr("No categories yet. Create one before recording an expense.")}</Text> : null}
        {(categories.data ?? []).map((category) => (
          <View key={category.id} style={shadow} className="rounded-2xl bg-card px-4 py-3">
            <Text className="text-base font-semibold text-ink">{category.name}</Text>
            <Pressable
              onPress={() =>
                Alert.alert(tr("Delete {name}?", { name: category.name }), tr("This removes the category."), [
                  { text: tr("Cancel"), style: "cancel" },
                  { text: tr("Delete"), style: "destructive", onPress: () => remove.mutate(category.id) },
                ])
              }
              className="mt-2"
            >
              <Text className="text-sm font-semibold text-bad">{tr("Delete")}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <ActionBar>
        <Fab onPress={() => setOpen(true)} />
      </ActionBar>
      <FormSheet visible={open} title={tr("New category")} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Category name")} />
        {error ? <Notice text={error} /> : null}
        <Button
          label={save.isPending ? tr("Saving...") : tr("Add")}
          disabled={save.isPending}
          onPress={() => {
            const trimmed = name.trim();
            if (!trimmed) {
              setError("Enter a category name.");
              return;
            }
            save.mutate(trimmed);
          }}
        />
      </FormSheet>
    </View>
  );
}

export default withModule("expenses", ExpenseCategoriesScreen);
