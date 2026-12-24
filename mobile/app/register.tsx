import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { Button, Field, Loading, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";
import { checkStockName, registerStock, slugError, slugifyStockName, type StockNameCheck } from "@/lib/tenant";
import { useSavedStock } from "@/lib/use-saved-stock";

export default function RegisterScreen() {
  const { data: session, isPending } = authClient.useSession();
  const savedStock = useSavedStock();
  const router = useRouter();
  const { t } = useI18n();
  const [stockName, setStockName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [availability, setAvailability] = useState<StockNameCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const slug = slugifyStockName(stockName);
  const nameProblem = stockName.trim()
    ? !slug
      ? t("businessNameTwoChars")
      : slugError(slug)
    : null;

  useEffect(() => {
    if (!stockName.trim() || nameProblem || !slug) {
      setAvailability(null);
      setChecking(false);
      return;
    }

    setAvailability(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setChecking(true);
      checkStockName(stockName, controller.signal)
        .then(setAvailability)
        .catch((reason: unknown) => {
          if (reason instanceof Error && reason.name === "AbortError") return;
          setAvailability(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setChecking(false);
        });
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [stockName, slug, nameProblem]);

  if (isPending || savedStock === undefined) return <Loading />;
  if (session && savedStock) return <Redirect href="/" />;

  async function submit() {
    if (nameProblem || taken) {
      setError(nameProblem || t("subdomainTaken"));
      return;
    }
    setError(null);
    setPending(true);
    try {
      const created = await registerStock({
        stockName: stockName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        ownerEmail: ownerEmail.trim(),
        password,
      });
      const signedIn = await authClient.signIn.email({ email: created.ownerEmail, password });
      if (signedIn.error) {
        setError(signedIn.error.message || "The stock was created. Sign in with the owner email.");
        setPending(false);
        router.replace("/login");
        return;
      }
      router.replace("/");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the stock.");
      setPending(false);
    }
  }

  const current = availability?.slug === slug ? availability : null;
  const taken = current?.available === false;
  const free = current?.available === true;
  const address = slug && !nameProblem ? current?.url ?? null : null;
  const ready =
    stockName.trim().length >= 2 &&
    phone.trim().length >= 8 &&
    email.includes("@") &&
    ownerEmail.includes("@") &&
    password.length >= 8 &&
    !nameProblem &&
    !taken &&
    !checking;

  const statusMessage = nameProblem
    ? nameProblem
    : !slug
      ? t("nameUniqueAddress")
      : checking
        ? t("subdomainChecking")
        : taken
          ? t("subdomainTaken")
          : free
            ? t("subdomainAvailable")
            : t("nameUniqueAddress");

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-5 px-6 py-12" keyboardShouldPersistTaps="handled">
        <View>
          <Text className="text-3xl font-bold text-ink">Register a stock</Text>
          <Text className="mt-1 text-base text-muted">This creates your stock. The name becomes its address, and the owner email is the login.</Text>
        </View>
        <Field label="Stock name" value={stockName} onChangeText={setStockName} placeholder="Abebe Shop" />
        <View className={`rounded-xl px-3 py-2 ${taken || nameProblem ? "bg-bad/10" : free ? "bg-good/15" : "bg-card"}`}>
          {address ? <Text className="text-sm font-semibold text-ink">{address}</Text> : slug && !nameProblem ? <Text className="text-sm font-semibold text-ink">{slug}</Text> : null}
          <Text className={`text-sm ${taken || nameProblem ? "text-bad" : free ? "text-good" : "text-muted"} ${address || (slug && !nameProblem) ? "mt-1" : ""}`}>
            {statusMessage}
          </Text>
        </View>
        <Field label="Phone number" value={phone} onChangeText={setPhone} keyboard="phone-pad" placeholder="+2519…" />
        <Field label="Business email" value={email} onChangeText={setEmail} keyboard="email-address" placeholder="shop@abebe.et" />
        <Field label="Owner email" value={ownerEmail} onChangeText={setOwnerEmail} keyboard="email-address" placeholder="owner@abebe.et" />
        <Field label="Password" value={password} onChangeText={setPassword} secure placeholder="At least 8 characters" />
        {error ? <Notice text={error} /> : null}
        <Button label={pending ? "Creating the stock..." : "Create stock"} disabled={pending || !ready} onPress={() => void submit()} />
        <Button label="Already have an account? Sign in" tone="plain" onPress={() => router.replace("/login")} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
