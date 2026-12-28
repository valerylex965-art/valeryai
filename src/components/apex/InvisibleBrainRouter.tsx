import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getVault, logAudit } from "@/lib/apex-store";
import { sentenceChunks, type BrainEvent } from "@/lib/brain-stream";
import type { BrainReply, BrainResult, FileSpec, Mood } from "@/lib/brain-schema";

import { createFile, KIND_LABELS, saveToDevice, type PreviewState } from "./AutoStorageAndMediaFactory";
import type { VoiceVision } from "./VoiceVisionEngine";

export interface Line {
  role: "user" | "assistant";
  content: string;
}

export type BrainPhase = "idle" | "thinking" | "speaking";

const BRAND_NAMES = { bmw: "BMW", mercedes: "Mercedes-Benz", vw: "VW" } as const;

/** Sends a command to the car's own bridge address saved in the vault. */
async function sendVehicleCommand(vehicle: BrainReply["vehicle"]) {
  if (vehicle.command === "none" || vehicle.brand === "none") return;
  const link = getVault().vehicles[vehicle.brand];
  const name = BRAND_NAMES[vehicle.brand];
  if (!link.webhookUrl) {
    toast.error(`${name} is not linked yet. Add it behind the gear icon.`);
    return;
  }
  try {
    const response = await fetch(link.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(link.token ? { Authorization: `Bearer ${link.token}` } : {}),
      },
      body: JSON.stringify({ command: vehicle.command, brand: vehicle.brand, provider: link.provider }),
    });
    if (!response.ok) throw new Error(String(response.status));
    logAudit(`Vehicle command "${vehicle.command}" sent to ${name}`);
    toast.success(`${name}: "${vehicle.command}" sent`);
  } catch {
    logAudit(`Vehicle command "${vehicle.command}" to ${name} failed`);
    toast.error(`${name} did not answer the "${vehicle.command}" command.`);
  }
}

/**
 * The unseen mind behind both faces: sends what was said (and the camera frame, when
 * vision is on) for reasoning, then routes the answer to voice, files and vehicles.
 */
export function useBrainRouter(voice: VoiceVision) {
  const [lines, setLines] = useState<Line[]>([]);
  const [phase, setPhase] = useState<BrainPhase>("idle");
  const [mood, setMood] = useState<Mood>("neutral");
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const linesRef = useRef<Line[]>([]);
  const phaseRef = useRef<BrainPhase>("idle");
  const turn = useRef(0);
  const request = useRef<AbortController | null>(null);
  const speechMuted = useRef(false);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const previewUrl = useRef("");

  const commit = (next: Line[]) => {
    linesRef.current = next;
    setLines(next);
  };
  const move = (next: BrainPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const showPreview = useCallback((next: PreviewState | null) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = next?.status === "saved" ? next.url : "";
    setPreview(next);
  }, []);

  useEffect(
    () => () => {
      request.current?.abort();
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  const makeFile = useCallback(
    async (spec: FileSpec) => {
      if (spec.kind === "none") return;
      const kind = spec.kind;
      const title = spec.title.trim() || KIND_LABELS[kind];
      const vault = getVault();
      showPreview({ status: "creating", kind, title });
      try {
        const file = await createFile(spec, vault.persona);
        const destination = await saveToDevice(file.blob, file.filename, vault.storagePath);
        showPreview({ status: "saved", file, url: URL.createObjectURL(file.blob), destination });
        toast.success("Saved directly to Device Storage / SD Card", { description: file.filename });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "The file could not be created.";
        showPreview({ status: "failed", kind, title, reason });
        toast.error(reason);
      }
    },
    [showPreview],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 4000);
      if (!text) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      speechMuted.current = false;
      const id = ++turn.current;
      const speaker = voiceRef.current;
      const vault = getVault();

      speaker.stopSpeaking();
      speaker.pauseListening();
      const history: Line[] = [...linesRef.current, { role: "user" as const, content: text }].slice(-12);
      commit(history);
      move("thinking");

      let spokenLength = 0;
      let speechQueue = Promise.resolve();
      const queueText = (full: string, final = false) => {
        const { chunks } = sentenceChunks(full.slice(spokenLength), final);
        for (const chunk of chunks) {
          const offset = full.indexOf(chunk, spokenLength);
          spokenLength = offset + chunk.length;
          speechQueue = speechQueue.then(async () => {
            if (id !== turn.current || speechMuted.current) return;
            move("speaking");
            await speaker.speak(chunk);
          });
        }
      };
      let result: BrainResult = { ok: false, error: "The reply ended before it was complete. Please try again." };
      try {
        const response = await fetch("/api/brain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            persona: vault.persona,
            language: vault.language,
            messages: history,
            image: speaker.cameraOn ? speaker.captureFrame() : null,
            vehicles: (["bmw", "mercedes", "vw"] as const).filter((brand) => vault.vehicles[brand].webhookUrl),
            consents: (["stitch", "ozow", "bank", "cipc"] as const).filter((key) => vault.consents[key].granted),
          }),
        });
        if (!response.ok || !response.body) throw new Error("Unable to connect");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const frames = buffer.split("\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            if (!frame.trim() || id !== turn.current) continue;
            const event: BrainEvent = JSON.parse(frame);
            if (event.type === "text") {
              commit([...history, { role: "assistant", content: event.text }]);
              queueText(event.text);
            } else result = event.result;
          }
          if (done) break;
        }
      } catch {
        if (id !== turn.current) return;
        result = { ok: false, error: "I could not reach my reasoning core. Please check your connection." };
      }
      if (id !== turn.current) return;
      if (result.ok) {
        setMood(result.reply.mood);
        commit([...history, { role: "assistant", content: result.reply.reply }]);
        queueText(result.reply.reply, true);
        void makeFile(result.reply.file);
        void sendVehicleCommand(result.reply.vehicle);
      } else {
        speechMuted.current = true;
        speaker.stopSpeaking();
        setMood("neutral");
        commit(history);
        toast.error(result.error);
      }
      await speechQueue;
      if (id !== turn.current) return;
      request.current = null;
      move("idle");
      voiceRef.current.resumeListening();
    },
    [makeFile],
  );

  const interrupt = useCallback(() => {
    speechMuted.current = true;
    voiceRef.current.stopSpeaking();
  }, []);

  return {
    lines,
    phase,
    mood,
    preview,
    send,
    interrupt,
    dismissPreview: () => showPreview(null),
  };
}
