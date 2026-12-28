import { createFileRoute } from "@tanstack/react-router";
import { Camera, CameraOff, Mic, MicOff, SendHorizontal, Settings, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { HolographicPreviewCard } from "@/components/apex/AutoStorageAndMediaFactory";
import { HiddenVaultModal } from "@/components/apex/HiddenVaultModal";
import { useBrainRouter } from "@/components/apex/InvisibleBrainRouter";
import { LivingCharacterStage, type Activity } from "@/components/apex/LivingCharacterStage";
import { CameraLens, useVoiceVision } from "@/components/apex/VoiceVisionEngine";
import { updateVault, useVault } from "@/lib/apex-store";
import { LANGUAGES, type LanguageCode, type Persona } from "@/lib/brain-schema";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "APEX SOVEREIGN OS — Lex & Valery" },
      {
        name: "description",
        content:
          "Talk hands-free to Lex or Valery: a living AI operating system with voice, camera vision, African languages and files saved straight to your device.",
      },
      { property: "og:title", content: "APEX SOVEREIGN OS — Lex & Valery" },
      {
        property: "og:description",
        content: "A living, voice-first AI operating system with two faces: Valery and Lex.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const NAMES: Record<Persona, string> = { valery: "Valery", lex: "Lex" };
const STARTERS = ["Make me a PDF report on my week", "Compose a calm music track", "Create a budget spreadsheet"];

/** Uses /valery-face.png or /lex-face.png when the owner has added one. */
function useBundledPhoto(persona: Persona) {
  const [found, setFound] = useState<Partial<Record<Persona, string>>>({});
  useEffect(() => {
    const src = persona === "valery" ? "/valery-avatar.png" : "/lex-face.png";
    const probe = new Image();
    probe.onload = () => setFound((current) => ({ ...current, [persona]: src }));
    probe.src = src;
    return () => {
      probe.onload = null;
    };
  }, [persona]);
  return found[persona] ?? null;
}

function Index() {
  const vault = useVault();
  const [vaultOpen, setVaultOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const sendRef = useRef<(text: string) => void>(() => {});

  const voice = useVoiceVision({
    persona: vault.persona,
    language: vault.language,
    elevenLabsKey: vault.keys.elevenlabs,
    onHeard: (text) => sendRef.current(text),
    onProblem: (message) => toast.error(message),
  });
  const brain = useBrainRouter(voice);
  sendRef.current = (text) => void brain.send(text);

  const bundledPhoto = useBundledPhoto(vault.persona);
  const photo = vault.portraits[vault.persona] || (vault.persona === "valery" ? "/valery-avatar.png" : bundledPhoto);

  useEffect(() => {
    document.documentElement.dataset["persona"] = vault.persona;
  }, [vault.persona]);

  const activity: Activity = brain.phase !== "idle" ? brain.phase : voice.listening ? "listening" : "idle";
  const name = NAMES[vault.persona];
  const newestFirst = [...brain.lines].reverse();
  const lastReply = newestFirst.find((line) => line.role === "assistant")?.content;
  const lastSaid = newestFirst.find((line) => line.role === "user")?.content;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    void brain.send(draft);
    setDraft("");
  };

  const roundButton =
    "grid size-11 shrink-0 place-items-center rounded-full border border-border transition-colors hover:bg-accent disabled:opacity-40";
  const activeButton = "border-persona bg-persona/15 text-persona";

  return (
    <main className="apex-shell relative flex min-h-dvh flex-col overflow-hidden">
      <div aria-hidden className="ambient pointer-events-none absolute inset-0" />

      <header className="apex-header relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-4 sm:px-6">
        <p className="hidden font-display text-[10px] tracking-[0.3em] text-muted-foreground sm:block">
          APEX SOVEREIGN OS
        </p>
        <span className="sm:hidden" />
        <div role="tablist" aria-label="Choose character" className="glass flex rounded-full p-1">
          {(["valery", "lex"] as const).map((persona) => (
            <button
              key={persona}
              type="button"
              role="tab"
              aria-selected={vault.persona === persona}
              onClick={() => {
                brain.interrupt();
                updateVault((v) => ({ ...v, persona }));
              }}
              className={`min-h-11 rounded-full px-5 py-1.5 text-xs tracking-[0.25em] transition-all duration-300 ${
                vault.persona === persona
                  ? "bg-persona text-primary-foreground shadow-[0_0_24px_-6px_var(--persona)]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {NAMES[persona].toUpperCase()}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setVaultOpen(true)}
          aria-label="Open system vault"
          className="glass grid size-11 place-items-center justify-self-end rounded-full text-muted-foreground transition-colors hover:text-persona"
        >
          <Settings className="size-4.5" />
        </button>
      </header>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-5 px-4 py-6 lg:flex-row lg:items-center lg:gap-10">
        <div className="hidden w-72 justify-end lg:flex">
          <CameraLens voice={voice} />
        </div>
        <LivingCharacterStage
          persona={vault.persona}
          activity={activity}
          mood={brain.mood}
          mouth={voice.mouth}
          listeningLevel={voice.listeningLevel}
          photo={photo}
        />
        <div className="flex w-full max-w-xs flex-col items-center gap-4 lg:w-72 lg:items-start">
          <div className="lg:hidden">
            <CameraLens voice={voice} />
          </div>
          {brain.preview && <HolographicPreviewCard state={brain.preview} onDismiss={brain.dismissPreview} />}
        </div>
      </div>

      <footer className="apex-footer relative z-10 mx-auto w-full max-w-2xl space-y-3 px-4 pb-5">
        <div aria-live="polite" className="min-h-14 space-y-1 text-center">
          {voice.interim ? (
            <p className="text-sm text-muted-foreground italic">{voice.interim}…</p>
          ) : (
            <>
              {lastSaid && <p className="truncate text-xs text-muted-foreground">You: {lastSaid}</p>}
              <p className="text-sm leading-relaxed text-balance">
                {lastReply ?? `Tap the microphone or type to talk to ${name}.`}
              </p>
            </>
          )}
        </div>

        {!brain.lines.length && (
          <div className="flex flex-wrap justify-center gap-2">
            {STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                                onClick={() => void brain.send(starter)}
                className="glass rounded-full px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                {starter}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="glass flex items-center gap-2 rounded-full p-1.5">
          <button
            type="button"
            onClick={voice.toggleHandsFree}
            aria-pressed={voice.handsFree}
            aria-label={voice.handsFree ? "Stop hands-free listening" : "Start hands-free listening"}
            className={`${roundButton} ${voice.handsFree ? activeButton : ""}`}
          >
            {voice.handsFree ? <Mic className="size-4.5" /> : <MicOff className="size-4.5" />}
          </button>
          <button
            type="button"
            onClick={() => void voice.toggleCamera()}
            aria-pressed={voice.cameraOn}
            aria-label={voice.cameraOn ? "Turn camera vision off" : "Turn camera vision on"}
            className={`${roundButton} ${voice.cameraOn ? activeButton : ""}`}
          >
            {voice.cameraOn ? <Camera className="size-4.5" /> : <CameraOff className="size-4.5" />}
          </button>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={4000}
            aria-label={`Message ${name}`}
            placeholder={`Ask ${name} anything…`}
            className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-hidden placeholder:text-muted-foreground"
          />
          {brain.phase === "speaking" ? (
            <button type="button" onClick={brain.interrupt} aria-label="Stop speaking" className={`${roundButton} ${activeButton}`}>
              <Square className="size-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send message"
              className={`${roundButton} bg-persona text-primary-foreground hover:bg-persona/85`}
            >
              <SendHorizontal className="size-4.5" />
            </button>
          )}
        </form>

        <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
          <label htmlFor="language">Language</label>
          <select
            id="language"
            value={vault.language}
            onChange={(event) => updateVault((v) => ({ ...v, language: event.target.value as LanguageCode }))}
            className="rounded-full border border-border bg-background px-2 py-1 text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
          {voice.usingElevenLabs && <span>· Powered by ElevenLabs</span>}
        </div>
      </footer>

      <HiddenVaultModal open={vaultOpen} onOpenChange={setVaultOpen} vault={vault} />
    </main>
  );
}
