"use client";

import { PublicPage } from "@/components/public-page";
import { useAppearance } from "@/lib/appearance";
import { privacyPolicy } from "@/lib/privacy-policy";
import { supportEmail } from "@/lib/support";

export function PrivacyPolicy() {
  const { t, language } = useAppearance();
  const policy = privacyPolicy[language === "am" ? "am" : "en"];
  return (
    <PublicPage title={t("privacyPolicy")} note={policy.updated}>
      <p>{policy.intro}</p>
      {policy.sections.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-semibold">{section.title}</h2>
          {section.text ? <p className="mt-1.5 text-muted-foreground">{section.text}</p> : null}
          {section.points ? (
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
              {section.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      <p className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
        <a href="/delete-account" className="text-[var(--theme)] hover:underline">
          {t("deleteAccount")}
        </a>
        <a href={`mailto:${supportEmail}`} className="text-[var(--theme)] hover:underline">
          {supportEmail}
        </a>
      </p>
    </PublicPage>
  );
}
