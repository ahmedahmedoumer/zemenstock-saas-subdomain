"use client";

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { askAssistant } from "@/lib/api";
import { useAppearance, useT } from "@/lib/appearance";
import { errorText } from "@/lib/queries";

type Assistant = {
  open: boolean;
  draft: string;
  listening: boolean;
  waiting: boolean;
  messages: { id: string; from: "you" | "assistant"; text: string }[];
};

const useAssistant = create<Assistant>()(() => ({ open: false, draft: "", listening: false, waiting: false, messages: [] }));

const voiceSamples = ["voiceSampleLow", "voiceSampleSold", "voiceSampleWarehouse"] as const;

export function AssistantButton() {
  const t = useT();
  const { open, draft, listening, waiting, messages } = useAssistant();
  const language = useAppearance((state) => state.language);
  const listenTimer = useRef<number | null>(null);
  const sampleIndex = useRef(0);

  useEffect(() => {
    useAssistant.setState({ messages: [{ id: "greeting", from: "assistant", text: t("assistantGreeting") }] });
  }, [t]);

  useEffect(
    () => () => {
      if (listenTimer.current) window.clearTimeout(listenTimer.current);
      // Another person may sign in without loading the page again.
      useAssistant.setState(useAssistant.getInitialState(), true);
    },
    [],
  );

  function stopListening() {
    if (listenTimer.current) window.clearTimeout(listenTimer.current);
    listenTimer.current = null;
    useAssistant.setState({ listening: false });
  }

  async function pushExchange(text: string) {
    const id = `${Date.now()}`;
    useAssistant.setState((state) => ({ messages: [...state.messages, { id: `${id}-you`, from: "you", text }], draft: "", waiting: true }));
    const answer = await askAssistant(text, language).then(
      ({ reply }) => reply,
      (error: unknown) => errorText(error, t("assistantNoAnswer")) ?? t("assistantNoAnswer"),
    );
    // The chat is emptied when somebody else signs in, and this answer is not theirs.
    useAssistant.setState((state) =>
      state.messages.some((message) => message.id === `${id}-you`)
        ? { messages: [...state.messages, { id: `${id}-ai`, from: "assistant", text: answer }], waiting: false }
        : state,
    );
  }

  function send() {
    const text = draft.trim();
    if (!text || listening || waiting) return;
    void pushExchange(text);
  }

  function speak() {
    if (waiting) return;
    if (listening) {
      stopListening();
      return;
    }
    const phrase = t(voiceSamples[sampleIndex.current % voiceSamples.length]);
    sampleIndex.current += 1;
    useAssistant.setState({ listening: true });
    useAssistant.setState({ draft: "" });
    listenTimer.current = window.setTimeout(() => {
      useAssistant.setState({ draft: phrase });
      listenTimer.current = window.setTimeout(() => {
        void pushExchange(phrase);
        useAssistant.setState({ listening: false });
        listenTimer.current = null;
      }, 450);
    }, 1100);
  }

  function toggle() {
    stopListening();
    useAssistant.setState((state) => ({ open: !state.open }));
  }

  return (
    <div className="fixed right-4 bottom-24 z-30 flex flex-col items-end md:right-5 md:bottom-16">
      {open ? (
        <section className="mb-3 flex h-[420px] w-[min(360px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
          <p className="px-4 pt-3 text-center text-[11px] text-zinc-400">{t("poweredByGemini")}</p>
          <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3 text-sm">
            {messages.map((message) => (
              <p
                key={message.id}
                className={`max-w-[92%] rounded-2xl px-3 py-2 leading-relaxed ${
                  message.from === "you" ? "ml-auto bg-[#e8f0fe] text-[#1a3a6b]" : "bg-[#f1f3f4] text-[#3c4043]"
                }`}
              >
                {message.text}
              </p>
            ))}
            {waiting ? <p role="status" aria-label={t("loading")} className="w-fit animate-pulse rounded-2xl bg-[#f1f3f4] px-3 py-2 text-[#3c4043]">…</p> : null}
          </div>
          {listening ? (
            <p className="px-4 pb-1 text-[11px] font-medium text-[#d93025]" role="status">
              {t("listening")}
            </p>
          ) : null}
          <form
            className="flex items-end gap-2 px-3 pb-3"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <textarea
              value={draft}
              rows={2}
              disabled={listening}
              onChange={(event) => useAssistant.setState({ draft: event.target.value })}
              placeholder={listening ? t("listening") : t("askAboutStock")}
              className="max-h-24 min-h-10 min-w-0 flex-1 resize-none rounded-xl bg-[#f1f3f4] px-3 py-2 text-sm text-[#3c4043] outline-none placeholder:text-zinc-400 disabled:opacity-70"
            />
            <button
              type="button"
              aria-label={listening ? t("listening") : t("voiceAssist")}
              aria-pressed={listening}
              onClick={speak}
              className={`mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                listening ? "animate-pulse bg-[#d93025] text-white" : "bg-[#e8f0fe] text-[#1a73e8]"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M6 11a6 6 0 0 0 12 0" strokeLinecap="round" />
                <path d="M12 17v3" strokeLinecap="round" />
                <path d="M9 21h6" strokeLinecap="round" />
              </svg>
            </button>
            <button type="submit" disabled={listening || waiting} className="mb-1 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-[#1a73e8] disabled:opacity-40">
              {t("send")}
            </button>
          </form>
        </section>
      ) : null}
      <button
        type="button"
        aria-label={open ? t("closeAssistant") : t("aiAssistance")}
        onClick={toggle}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1a73e8] text-white shadow-[0_6px_16px_rgba(26,115,232,0.32)]"
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v8A2.5 2.5 0 0 1 16.5 16H9l-4 3.2V5.5Z" />
          </svg>
        )}
      </button>
    </div>
  );
}
