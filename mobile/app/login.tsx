import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AccessScreen } from "@/components/stock-access";
import { Button, Field, Loading, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";
import { tr } from "@/lib/i18n-text";
import { synchronize } from "@/lib/offline/engine";
import { findStock, myStocks, saveTenantSlug, serverUnreachableMessage, type MyStock } from "@/lib/tenant";
import { useLeaveStock } from "@/lib/use-leave-stock";
import { rememberSignedInSession, useAppSession } from "@/lib/use-app-session";

export default function LoginScreen() {
  const { data: session, isPending, savedStock } = useAppSession();
  const router = useRouter();
  const { t } = useI18n();
  const { again } = useLocalSearchParams<{ again?: string }>();
  const { leave, sheet } = useLeaveStock();
  // Signing in again after the login ran out keeps the stock and the person, so waiting changes stay theirs.
  const returning = Boolean(again && session && savedStock);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [stockName, setStockName] = useState("");
  const [askStock, setAskStock] = useState(false);
  const [choices, setChoices] = useState<MyStock[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const savedEmail = session?.user.email;

  useEffect(() => {
    if (returning && savedEmail) setEmail(savedEmail);
  }, [returning, savedEmail]);

  if (isPending || savedStock === undefined) return <Loading />;
  if (session && savedStock && !again && !pending) return <Redirect href="/(app)/(tabs)" />;

  async function open(slug: string) {
    await saveTenantSlug(slug);
    void useI18n.getState().hydrate();
    await rememberSignedInSession(slug);
    if (returning) {
      void synchronize();
      if (router.canGoBack()) return router.back();
    }
    router.replace("/(app)/(tabs)");
  }

  async function signIn() {
    setError(null);
    setPending(true);
    try {
      const named = stockName.trim() ? (await findStock(stockName)).slug : null;
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) throw new Error(result.error.message || "Could not sign in.");
      if (returning && savedStock) return await open(savedStock);
      if (named) return await open(named);
      const stocks = await myStocks();
      if (stocks === null) {
        // A server that cannot list them needs the name.
        setAskStock(true);
        throw new Error("Enter the stock name.");
      }
      if (stocks.length === 0) throw new Error("This account is not a member of any stock.");
      if (stocks.length === 1) return await open(stocks[0].slug);
      setChoices(stocks);
      setPending(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : serverUnreachableMessage());
      setPending(false);
    }
  }

  if (choices.length) {
    return (
      <AccessScreen title={tr("Choose a stock")} hint={tr("Your account belongs to more than one stock.")}>
        {choices.map((stock) => (
          <Pressable key={stock.slug} onPress={() => void open(stock.slug)} className="rounded-2xl border border-line bg-card px-4 py-4 active:opacity-70">
            <Text className="text-base font-bold text-ink">{stock.stockName}</Text>
            <Text className="text-sm text-muted">{stock.slug}</Text>
          </Pressable>
        ))}
      </AccessScreen>
    );
  }

  return (
    <AccessScreen
      title={returning ? tr("Sign in again") : t("openStock")}
      hint={returning ? tr("Enter your password to send the changes saved on this phone.") : tr("Sign in with your email. Your stock opens by itself.")}
    >
      {returning ? (
        <View className="rounded-2xl bg-card px-4 py-3">
          <Text className="text-base font-bold text-ink">{savedStock}</Text>
          <Text className="text-sm text-muted">{email}</Text>
        </View>
      ) : (
        <Field label={tr("Email")} value={email} onChangeText={setEmail} keyboard="email-address" placeholder="owner@abebe.et" />
      )}
      <Field label={t("password")} value={password} onChangeText={setPassword} secure placeholder={t("password")} />
      {askStock ? <Field label={t("businessName")} value={stockName} onChangeText={setStockName} placeholder="Abebe Shop" /> : null}
      {error ? <Notice text={error} /> : null}
      <Button label={pending ? t("signingIn") : t("signIn")} disabled={pending || !email.includes("@") || password.length < 8} onPress={() => void signIn()} />
      {returning ? (
        <Button label={tr("Use a different account")} tone="plain" onPress={() => void leave({ otherStock: true })} />
      ) : (
        <Button label={t("registerStock")} tone="plain" onPress={() => router.push("/register")} />
      )}
      {sheet}
    </AccessScreen>
  );
}
