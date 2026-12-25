import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { AccessScreen } from "@/components/stock-access";
import { Button, Field, Loading, Notice } from "@/components/ui";
import { privacyPolicyUrl } from "@/lib/account";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";
import { tr, trMessage } from "@/lib/i18n-text";
import { writeOnboardingDone } from "@/lib/prefs";
import { checkStockName, registerStock, serverUnreachableMessage, slugError, slugifyStockName, type StockNameCheck } from "@/lib/tenant";
import { rememberSignedInSession, useAppSession } from "@/lib/use-app-session";

export default function RegisterScreen() {
  const { data: session, isPending, savedStock } = useAppSession();
  const router = useRouter();
  const { t } = useI18n();
  const [stockName, setStockName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [availability, setAvailability] = useState<StockNameCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const slug = slugifyStockName(stockName);
  const nameProblem = !stockName.trim()
    ? null
    : !slug
      ? "Write the stock name in English letters. You can add its Amharic name on the next page."
      : slugError(slug);

  useEffect(() => {
    setAvailability(null);
    if (!slug || nameProblem) {
      setChecking(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setChecking(true);
      checkStockName(stockName, controller.signal)
        .then(setAvailability)
        // Registering checks the name again, so a failed check does not stop anyone.
        .catch(() => undefined)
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
  if (session && savedStock && !pending) return <Redirect href="/" />;

  const current = availability?.slug === slug ? availability : null;
  const taken = current?.available === false;
  const free = current?.available === true;
  const ready = Boolean(slug) && phone.trim().length >= 8 && email.includes("@") && password.length >= 8 && !nameProblem && !taken && !checking;

  async function submit() {
    setError(null);
    setPending(true);
    try {
      const owner = email.trim();
      const created = await registerStock({ stockName: stockName.trim(), phone: phone.trim(), email: owner, ownerEmail: owner, password });
      await writeOnboardingDone();
      const signedIn = await authClient.signIn.email({ email: created.ownerEmail, password });
      if (signedIn.error) {
        router.replace("/login");
        return;
      }
      await rememberSignedInSession(created.slug);
      router.replace({ pathname: "/setup", params: { name: created.stockName, phone: phone.trim(), email: owner } });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : serverUnreachableMessage());
      setPending(false);
    }
  }

  const status = nameProblem
    ? trMessage(nameProblem)
    : checking
      ? t("subdomainChecking")
      : taken
        ? t("subdomainTaken")
        : free
          ? t("subdomainAvailable")
          : t("nameUniqueAddress");
  const bad = Boolean(taken || nameProblem);

  return (
    <AccessScreen title={tr("Create your stock")} hint={tr("It takes a minute, and you can start selling right after.")}>
      <Field label={t("businessName")} value={stockName} onChangeText={setStockName} placeholder="Abebe Shop" />
      <View className={`-mt-2 rounded-xl px-3 py-2 ${bad ? "bg-bad/10" : free ? "bg-good/15" : "bg-card"}`}>
        {slug && !nameProblem ? <Text className="mb-1 text-sm font-semibold text-ink">{current?.url ?? slug}</Text> : null}
        <Text className={`text-sm ${bad ? "text-bad" : free ? "text-good" : "text-muted"}`}>{status}</Text>
      </View>
      <Field label={tr("Phone number")} value={phone} onChangeText={setPhone} keyboard="phone-pad" placeholder="+2519…" />
      <Field label={tr("Your email, used to sign in")} value={email} onChangeText={setEmail} keyboard="email-address" placeholder="owner@abebe.et" />
      <Field label={t("password")} value={password} onChangeText={setPassword} secure placeholder={tr("At least 8 characters")} />
      {error ? <Notice text={error} /> : null}
      <Button label={pending ? tr("Creating your stock...") : tr("Create stock")} disabled={pending || !ready} onPress={() => void submit()} />
      <Button label={tr("Already have an account? Sign in")} tone="plain" onPress={() => router.replace("/login")} />
      <Text accessibilityRole="link" onPress={() => void Linking.openURL(privacyPolicyUrl())} className="py-2 text-center text-sm font-semibold text-muted">
        {tr("Privacy policy")}
      </Text>
    </AccessScreen>
  );
}
