import { Image } from "expo-image";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { Button, Field, Loading, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { authUrl } from "@/lib/config";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { findStock, saveTenantSlug, serverUnreachableMessage } from "@/lib/tenant";
import { rememberSignedInSession, useAppSession } from "@/lib/use-app-session";

export default function LoginScreen() {
  const { data: session, isPending, savedStock } = useAppSession();
  const router = useRouter();
  const { t } = useI18n();
  const colors = useTheme((state) => state.colors);
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (savedStock) setSlug(savedStock);
  }, [savedStock]);

  if (isPending || savedStock === undefined) return <Loading />;
  if (session && savedStock) return <Redirect href="/(app)/(tabs)" />;

  async function signIn() {
    setError(null);
    setPending(true);
    try {
      let stockSlug = slug.trim();
      try {
        const stock = await findStock(slug);
        stockSlug = stock.slug;
      } catch (caught) {
        if (!savedStock || savedStock !== slug.trim().toLowerCase()) throw caught;
        stockSlug = savedStock;
      }
      await saveTenantSlug(stockSlug);
      await useI18n.getState().hydrate();
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setError(result.error.message || "Could not sign in.");
        setPending(false);
        return;
      }
      await rememberSignedInSession(stockSlug);
      router.replace("/(app)/(tabs)");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : serverUnreachableMessage());
      setPending(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View className="flex-1 justify-center gap-5 px-6">
        <View className="items-center gap-3">
          <Image source={require("../assets/images/icon.png")} style={{ width: 72, height: 72, borderRadius: 18 }} contentFit="cover" />
          <View className="w-full">
            <Text style={{ color: colors.ink }} className="text-3xl font-bold">
              {t("openStock")}
            </Text>
            <Text style={{ color: colors.muted }} className="mt-1 text-base">
              {t("openStockHint")}
            </Text>
          </View>
        </View>
        <Field label={t("businessName")} value={slug} onChangeText={setSlug} placeholder="Abebe Shop" />
        <Field label={t("ownerEmail")} value={email} onChangeText={setEmail} keyboard="email-address" placeholder="owner@abebe.et" />
        <Field label={t("password")} value={password} onChangeText={setPassword} secure placeholder={t("password")} />
        {error ? <Notice text={error} /> : null}
        <Text style={{ color: colors.muted }} className="text-xs">
          Server {authUrl()}
        </Text>
        <Button label={pending ? t("signingIn") : t("signIn")} disabled={pending || !slug.trim() || !email.trim() || password.length < 8} onPress={() => void signIn()} />
        <Button label={t("registerStock")} tone="plain" onPress={() => router.push("/register")} />
      </View>
    </KeyboardAvoidingView>
  );
}
