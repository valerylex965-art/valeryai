import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import type { LanguageCode, Persona } from "@/lib/brain-schema";

/* Minimal Web Speech typings: the DOM library does not ship them. */
interface RecognitionResult {
  isFinal: boolean;
  0?: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const source = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return source.SpeechRecognition ?? source.webkitSpeechRecognition;
}

/** Distinct tone for each face, for the device's built-in voices and for ElevenLabs. */
const VOICE_PROFILE: Record<Persona, { pitch: number; rate: number; hint: RegExp; elevenLabsVoice: string }> = {
  valery: {
    pitch: 1.15,
    rate: 1,
    hint: /female|woman|zira|samantha|karen|tessa|moira|fiona|victoria|joana|luciana|leah|hazel|susan|catherine/i,
    elevenLabsVoice: "EXAVITQu4vr4xnSDxMaL",
  },
  lex: {
    pitch: 0.75,
    rate: 0.96,
    hint: /\bmale|\bman\b|david|daniel|alex|fred|george|james|rishi|thomas|mark|oliver|luke/i,
    elevenLabsVoice: "nPczCjzI2devNBz1zQrb",
  },
};

function pickVoice(persona: Persona, language: LanguageCode) {
  const voices = window.speechSynthesis.getVoices();
  const prefix = language.split("-")[0] ?? "en";
  const pools = [
    voices.filter((voice) => voice.lang.replace("_", "-") === language),
    voices.filter((voice) => voice.lang.toLowerCase().startsWith(prefix)),
    voices.filter((voice) => voice.lang.replace("_", "-") === "en-ZA"),
    voices.filter((voice) => voice.lang.toLowerCase().startsWith("en")),
  ];
  const pool = pools.find((list) => list.length) ?? [];
  return pool.find((voice) => VOICE_PROFILE[persona].hint.test(voice.name)) ?? pool[0] ?? null;
}

function sentences(text: string) {
  return (text.match(/[^.!?…]+[.!?…]*/g) ?? [text]).map((part) => part.trim()).filter(Boolean);
}

export interface VoiceVision {
  canListen: boolean;
  handsFree: boolean;
  listening: boolean;
  interim: string;
  usingElevenLabs: boolean;
  /** 0..1 mouth opening, updated every frame while a voice plays. */
  mouth: RefObject<number>;
  listeningLevel: RefObject<number>;
  toggleHandsFree: () => void;
  pauseListening: () => void;
  resumeListening: () => void;
  speak: (text: string) => Promise<void>;
  stopSpeaking: () => void;
  cameraOn: boolean;
  cameraStream: MediaStream | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  toggleCamera: () => Promise<void>;
  captureFrame: () => string | null;
}

export function useVoiceVision(options: {
  persona: Persona;
  language: LanguageCode;
  elevenLabsKey: string;
  onHeard: (text: string) => void;
  onProblem: (message: string) => void;
}): VoiceVision {
  const [canListen, setCanListen] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  const latest = useRef(options);
  latest.current = options;

  const mouth = useRef(0);
  const listeningLevel = useRef(0);
  const micStream = useRef<MediaStream | null>(null);
  const micContext = useRef<AudioContext | null>(null);
  const micFrame = useRef(0);
  const finishSpeech = useRef<(() => void) | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const wantListening = useRef(false);
  const paused = useRef(false);
  const speechToken = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setCanListen(Boolean(recognitionCtor()));
    // Voices load late in some browsers; asking once warms the list.
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
  }, []);

  /* ---------------- listening ---------------- */

  const startRecognition = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || recognition.current || paused.current || !wantListening.current) return;
    const instance = new Ctor();
    instance.lang = latest.current.language;
    instance.continuous = false;
    instance.interimResults = true;
    instance.onresult = (event) => {
      let finalText = "";
      let partial = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? "";
        if (result?.isFinal) finalText += transcript;
        else partial += transcript;
      }
      setInterim(partial);
      if (finalText.trim()) {
        setInterim("");
        latest.current.onHeard(finalText.trim());
      }
    };
    instance.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantListening.current = false;
        setHandsFree(false);
        latest.current.onProblem("Microphone access is blocked. Allow it in your browser to talk hands-free.");
      }
    };
    instance.onend = () => {
      recognition.current = null;
      setListening(false);
      if (wantListening.current && !paused.current) window.setTimeout(startRecognition, 250);
    };
    try {
      instance.start();
      recognition.current = instance;
      setListening(true);
    } catch {
      recognition.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    recognition.current?.abort();
    setInterim("");
  }, []);

  const stopMeter = useCallback(() => {
    cancelAnimationFrame(micFrame.current);
    micStream.current?.getTracks().forEach((track) => track.stop());
    micStream.current = null;
    void micContext.current?.close();
    micContext.current = null;
    listeningLevel.current = 0;
  }, []);

  const toggleHandsFree = useCallback(async () => {
    if (!recognitionCtor()) {
      latest.current.onProblem("This browser cannot listen. Type your message, or open the app in Chrome.");
      return;
    }
    wantListening.current = !wantListening.current;
    setHandsFree(wantListening.current);
    if (wantListening.current) {
      startRecognition();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!wantListening.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        micStream.current = stream;
        const context = new AudioContext();
        micContext.current = context;
        await context.resume();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        const meter = () => {
          analyser.getByteTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, x) => sum + ((x - 128) / 128) ** 2, 0) / samples.length);
          listeningLevel.current = paused.current ? 0 : Math.min(1, rms * 6);
          micFrame.current = requestAnimationFrame(meter);
        };
        meter();
      } catch { stopMeter(); }
    } else { stopRecognition(); stopMeter(); }
  }, [startRecognition, stopRecognition, stopMeter]);

  const pauseListening = useCallback(() => {
    paused.current = true;
    stopRecognition();
  }, [stopRecognition]);

  const resumeListening = useCallback(() => {
    paused.current = false;
    startRecognition();
  }, [startRecognition]);

  // A language change takes effect on the next listening turn.
  useEffect(() => {
    if (recognition.current) recognition.current.abort();
  }, [options.language]);

  /* ---------------- speaking + lip-sync ---------------- */

  const stopSpeaking = useCallback(() => {
    speechToken.current += 1;
    finishSpeech.current?.();
    finishSpeech.current = null;
    cancelAnimationFrame(frame.current);
    mouth.current = 0;
    if (audio.current) {
      audio.current.pause();
      audio.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const speakWithElevenLabs = useCallback(async (text: string, token: number) => {
    const { persona, elevenLabsKey } = latest.current;
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_PROFILE[persona].elevenLabsVoice}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "xi-api-key": elevenLabsKey, "Content-Type": "application/json" },
        body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
      },
    );
    if (!response.ok) throw new Error(`ElevenLabs voice failed (${response.status})`);
    const url = URL.createObjectURL(await response.blob());
    if (token !== speechToken.current) { URL.revokeObjectURL(url); return; }

    const element = new Audio(url);
    audio.current = element;
    audioContext.current ??= new AudioContext();
    const context = audioContext.current;
    await context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaElementSource(element).connect(analyser);
    analyser.connect(context.destination);
    const wave = new Uint8Array(analyser.fftSize);

    const follow = () => {
      analyser.getByteTimeDomainData(wave);
      let sum = 0;
      for (const sample of wave) sum += ((sample - 128) / 128) ** 2;
      mouth.current = Math.min(1, Math.sqrt(sum / wave.length) * 5);
      frame.current = requestAnimationFrame(follow);
    };

    await new Promise<void>((resolve) => {
      finishSpeech.current = resolve;
      element.onended = () => resolve();
      element.onerror = () => resolve();
      element.onpause = () => resolve();
      follow();
      element.play().catch(() => resolve());
    });
    cancelAnimationFrame(frame.current);
    URL.revokeObjectURL(url);
    if (token === speechToken.current) mouth.current = 0;
  }, []);

  const speakWithDevice = useCallback(async (text: string, token: number) => {
    if (!("speechSynthesis" in window)) return;
    const { persona, language } = latest.current;
    const profile = VOICE_PROFILE[persona];
    const voice = pickVoice(persona, language);
    let pulse = 0;
    let talking = false;
    const started = performance.now();

    // The device voice gives no sound data, so the mouth follows its word timing.
    const follow = () => {
      const t = (performance.now() - started) / 1000;
      pulse *= 0.86;
      const syllables = Math.abs(Math.sin(t * 10.5)) * (0.55 + 0.45 * Math.abs(Math.sin(t * 2.7 + 1)));
      mouth.current = talking ? Math.min(1, 0.12 + syllables * 0.6 + pulse * 0.4) : 0;
      frame.current = requestAnimationFrame(follow);
    };
    follow();

    for (const sentence of sentences(text)) {
      if (token !== speechToken.current) break;
      await new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(sentence);
        utterance.lang = voice?.lang ?? language;
        if (voice) utterance.voice = voice;
        utterance.pitch = profile.pitch;
        utterance.rate = profile.rate;
        utterance.onstart = () => {
          talking = true;
        };
        utterance.onboundary = () => {
          pulse = 1;
        };
        const finish = () => {
          talking = false;
          finishSpeech.current = null;
          resolve();
        };
        finishSpeech.current = finish;
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      });
    }
    cancelAnimationFrame(frame.current);
    if (token === speechToken.current) mouth.current = 0;
  }, []);

  const speak = useCallback(
    async (text: string) => {
      stopSpeaking();
      const token = speechToken.current;
      if (!text.trim()) return;
      if (latest.current.elevenLabsKey) {
        try {
          await speakWithElevenLabs(text, token);
          return;
        } catch {
          cancelAnimationFrame(frame.current);
          latest.current.onProblem("The ElevenLabs voice did not answer, so I used this device's voice.");
        }
      }
      if (token === speechToken.current) await speakWithDevice(text, token);
    },
    [speakWithDevice, speakWithElevenLabs, stopSpeaking],
  );

  /* ---------------- camera vision ---------------- */

  const toggleCamera = useCallback(async () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraStream(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      latest.current.onProblem("This device has no camera the browser can use.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraStream(stream);
    } catch {
      latest.current.onProblem("Camera access is blocked. Allow it in your browser to use vision.");
    }
  }, []);

  const captureFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const scale = Math.min(1, 640 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.7);
  }, []);

  useEffect(
    () => () => {
      wantListening.current = false;
      stopMeter();
      finishSpeech.current?.();
      recognition.current?.abort();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      cancelAnimationFrame(frame.current);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      audio.current?.pause();
    },
    [stopMeter],
  );

  return {
    canListen,
    handsFree,
    listening,
    interim,
    usingElevenLabs: Boolean(options.elevenLabsKey),
    mouth,
    listeningLevel,
    toggleHandsFree,
    pauseListening,
    resumeListening,
    speak,
    stopSpeaking,
    cameraOn: Boolean(cameraStream),
    cameraStream,
    videoRef,
    toggleCamera,
    captureFrame,
  };
}

/** The discreet live camera lens shown while vision is on. */
export function CameraLens({ voice }: { voice: VoiceVision }) {
  const { cameraStream, videoRef } = voice;
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.srcObject = cameraStream;
  }, [cameraStream, videoRef]);

  if (!cameraStream) return null;
  return (
    <div className="glass glow-persona animate-in fade-in zoom-in-95 relative size-28 overflow-hidden rounded-full duration-300 sm:size-36">
      <video ref={videoRef} autoPlay muted playsInline className="size-full object-cover" aria-label="Live camera view" />
      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background/70 px-2 py-0.5 text-[9px] tracking-[0.2em] text-persona uppercase">
        Vision
      </span>
    </div>
  );
}
