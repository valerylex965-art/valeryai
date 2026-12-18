import {
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Loader2,
  Music,
  Save,
  TriangleAlert,
  Video,
  X,
} from "lucide-react";

import type { FileKind, FileSpec, Persona } from "@/lib/brain-schema";
import type { StoragePath } from "@/lib/apex-store";

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

const EXTENSIONS: Record<FileKind, string> = {
  folder: "zip",
  music: "wav",
  video: "webm",
  picture: "png",
  pdf: "pdf",
  excel: "xlsx",
};

export const KIND_LABELS: Record<FileKind, string> = {
  folder: "Folder bundle",
  music: "Music track",
  video: "Video clip",
  picture: "Picture",
  pdf: "PDF report",
  excel: "Excel spreadsheet",
};

/** A safe file name for the device, with the right ending for its kind. */
export function fileNameFor(kind: FileKind, title: string, extension = EXTENSIONS[kind]) {
  const base = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || `apex-${kind}`}.${extension}`;
}

function seedFrom(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomFrom(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 16-bit mono PCM WAV bytes from samples in the range -1..1. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, Math.round(value * 32767), true);
  }
  return bytes;
}

/** A short original ambient piece: pad chords, bass and a plucked melody, seeded by the title. */
export function composeTrack(title: string, sampleRate = 22050, seconds = 16): Float32Array {
  const random = randomFrom(seedFrom(title));
  const scale = [0, 3, 5, 7, 10];
  const root = 110 * 2 ** (Math.floor(random() * 6) / 12);
  const beat = 60 / (84 + Math.floor(random() * 24));
  const freq = (step: number, octave: number) => {
    const degree = scale[((step % 5) + 5) % 5] ?? 0;
    return root * 2 ** (octave + degree / 12);
  };
  const chords = [0, 3, 1, 4].map((offset) => offset + Math.floor(random() * 2));
  const melody = Array.from({ length: 32 }, () => Math.floor(random() * 5));
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const barLength = beat * 4;

  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    const bar = Math.floor(t / barLength);
    const chord = chords[bar % chords.length] ?? 0;
    const inBar = t - bar * barLength;
    const padEnvelope = Math.min(1, inBar / 0.6) * Math.min(1, (barLength - inBar) / 0.6);
    let value = 0;
    for (const interval of [0, 2, 4]) {
      value += Math.sin(2 * Math.PI * freq(chord + interval, 1) * t) * 0.09 * padEnvelope;
    }
    value += Math.sin(2 * Math.PI * freq(chord, 0) * t) * 0.16 * padEnvelope;

    const noteIndex = Math.floor(t / (beat / 2));
    const inNote = t - noteIndex * (beat / 2);
    const note = melody[noteIndex % melody.length] ?? 0;
    const phase = freq(chord + note, 2) * t;
    const triangle = 2 * Math.abs(2 * (phase - Math.floor(phase + 0.5))) - 1;
    value += triangle * 0.2 * Math.exp(-inNote * 7);

    const fade = Math.min(1, t / 0.8) * Math.min(1, (seconds - t) / 1.5);
    out[i] = value * fade;
  }
  return out;
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ------------------------------------------------------------------ */
/* File makers                                                         */
/* ------------------------------------------------------------------ */

const ACCENT: Record<Persona, { hex: string; rgb: [number, number, number]; name: string }> = {
  valery: { hex: "#F59E0B", rgb: [245, 158, 11], name: "Valery" },
  lex: { hex: "#00F0FF", rgb: [0, 240, 255], name: "Lex" },
};

function paintScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  persona: Persona,
  time: number,
) {
  const random = randomFrom(seedFrom(title));
  ctx.fillStyle = "#05070C";
  ctx.fillRect(0, 0, width, height);
  const colors = [ACCENT[persona].hex, persona === "valery" ? "#00F0FF" : "#F59E0B", "#7c5cff"];
  for (let i = 0; i < 9; i++) {
    const x = (random() + Math.sin(time * 0.6 + i) * 0.06) * width;
    const y = (random() + Math.cos(time * 0.5 + i * 1.7) * 0.06) * height;
    const radius = (0.18 + random() * 0.34) * Math.min(width, height);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `${colors[i % colors.length]}66`);
    glow.addColorStop(1, "#05070C00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.strokeStyle = `${ACCENT[persona].hex}55`;
  ctx.lineWidth = Math.max(1, width / 600);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, (0.12 + i * 0.07 + Math.sin(time + i) * 0.01) * width, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#F5F7FA";
  ctx.font = `600 ${Math.round(width / 18)}px Sora, system-ui, sans-serif`;
  ctx.fillText(title.slice(0, 34), width / 2, height * 0.86, width * 0.9);
  ctx.fillStyle = ACCENT[persona].hex;
  ctx.font = `500 ${Math.round(width / 46)}px Sora, system-ui, sans-serif`;
  ctx.fillText(`APEX SOVEREIGN OS  ·  ${ACCENT[persona].name.toUpperCase()}`, width / 2, height * 0.92);
}

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not draw the picture"))), "image/png"),
  );
}

async function makePicture(spec: FileSpec, persona: Persona) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device cannot draw pictures");
  paintScene(ctx, 1024, 1024, spec.title, persona, 0);
  return canvasBlob(canvas);
}

async function makeVideo(spec: FileSpec, persona: Persona) {
  if (typeof MediaRecorder === "undefined") throw new Error("This browser cannot record video clips");
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device cannot draw video");
  const mime =
    ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  if (!mime) throw new Error("This browser cannot record video clips");
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: mime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  const started = performance.now();
  paintScene(ctx, 640, 360, spec.title, persona, 0);
  recorder.start();
  const timer = window.setInterval(() => {
    paintScene(ctx, 640, 360, spec.title, persona, (performance.now() - started) / 1000);
  }, 33);
  await new Promise((resolve) => window.setTimeout(resolve, 4000));
  window.clearInterval(timer);
  recorder.stop();
  await done;
  const type = mime.split(";")[0] ?? "video/webm";
  return { blob: new Blob(chunks, { type }), extension: type === "video/mp4" ? "mp4" : "webm" };
}

async function makePdf(spec: FileSpec, persona: Persona) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const [r, g, b] = ACCENT[persona].rgb;
  doc.setFillColor(5, 7, 12);
  doc.rect(0, 0, 595, 110, "F");
  doc.setFillColor(r, g, b);
  doc.rect(0, 110, 595, 3, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(doc.splitTextToSize(spec.title || "Report", 500) as string[], 48, 56);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(r, g, b);
  doc.text(`APEX SOVEREIGN OS  ·  Prepared by ${ACCENT[persona].name}  ·  ${new Date().toLocaleDateString()}`, 48, 92);

  doc.setTextColor(30, 30, 36);
  doc.setFontSize(11.5);
  let y = 150;
  const write = (line: string) => {
    if (y > 790) {
      doc.addPage();
      y = 60;
    }
    doc.text(line, 48, y);
    y += 17;
  };
  for (const paragraph of (spec.body || "No details were provided.").split(/\n+/)) {
    for (const line of doc.splitTextToSize(paragraph, 500) as string[]) write(line);
    y += 8;
  }
  for (const row of spec.rows) {
    for (const line of doc.splitTextToSize(row.join("   |   "), 500) as string[]) write(line);
  }
  return doc.output("blob");
}

async function makeExcel(spec: FileSpec) {
  const XLSX = await import("xlsx");
  const rows = spec.rows.length ? spec.rows : [["Item", "Notes"], [spec.title, spec.body]];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  const data = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([data], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

async function makeFolder(spec: FileSpec) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const files = spec.files.length
    ? spec.files
    : [{ name: "README.txt", content: `${spec.title}\n\n${spec.body}` }];
  const used = new Set<string>();
  files.forEach((file, index) => {
    let name = file.name.replace(/[\\:*?"<>|]/g, "").replace(/^\/+/, "") || `file-${index + 1}.txt`;
    if (used.has(name)) name = `${index + 1}-${name}`;
    used.add(name);
    zip.file(name, file.content);
  });
  return zip.generateAsync({ type: "blob" });
}

export interface MadeFile {
  kind: FileKind;
  title: string;
  filename: string;
  blob: Blob;
}

/** Builds the real file for what the character was asked to fetch or create. */
export async function createFile(spec: FileSpec, persona: Persona): Promise<MadeFile> {
  if (spec.kind === "none") throw new Error("Nothing to create");
  const kind = spec.kind;
  const title = spec.title.trim() || KIND_LABELS[kind];
  const named = { ...spec, title };
  let blob: Blob;
  let extension = EXTENSIONS[kind];
  if (kind === "picture") blob = await makePicture(named, persona);
  else if (kind === "music") blob = new Blob([encodeWav(composeTrack(title), 22050).buffer as ArrayBuffer], { type: "audio/wav" });
  else if (kind === "pdf") blob = await makePdf(named, persona);
  else if (kind === "excel") blob = await makeExcel(named);
  else if (kind === "folder") blob = await makeFolder(named);
  else {
    const video = await makeVideo(named, persona);
    blob = video.blob;
    extension = video.extension;
  }
  return { kind, title, filename: fileNameFor(kind, title, extension), blob };
}

/* ------------------------------------------------------------------ */
/* Saving to the device                                                */
/* ------------------------------------------------------------------ */

let saveFolder: FileSystemDirectoryHandle | null = null;

type FolderPicker = (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;

export function canChooseSaveFolder() {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

/** Lets the user point saves at a folder of their choice, such as an SD card. */
export async function chooseSaveFolder(): Promise<string | null> {
  const picker = (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;
  if (!picker) return null;
  saveFolder = await picker.call(window, { mode: "readwrite" });
  return saveFolder.name;
}

interface CapacitorBridge {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: {
      writeFile: (options: { path: string; data: string; directory: string; recursive: boolean }) => Promise<unknown>;
    };
  };
}

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(blob);
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Saves without asking: native storage in a phone build, a chosen folder, or the browser's Downloads. */
export async function saveToDevice(blob: Blob, filename: string, path: StoragePath): Promise<string> {
  const capacitor = (window as unknown as { Capacitor?: CapacitorBridge }).Capacitor;
  const filesystem = capacitor?.Plugins?.Filesystem;
  if (capacitor?.isNativePlatform?.() && filesystem) {
    await filesystem.writeFile({
      path: `APEX/${filename}`,
      data: await toBase64(blob),
      directory: path === "SD Card" ? "EXTERNAL_STORAGE" : "DOCUMENTS",
      recursive: true,
    });
    return path;
  }
  if (saveFolder) {
    try {
      const handle = await saveFolder.getFileHandle(filename, { create: true });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return saveFolder.name;
    } catch {
      saveFolder = null;
    }
  }
  downloadBlob(blob, filename);
  return path;
}

/* ------------------------------------------------------------------ */
/* Floating holographic preview card                                   */
/* ------------------------------------------------------------------ */

export type PreviewState =
  | { status: "creating"; kind: FileKind; title: string }
  | { status: "saved"; file: MadeFile; url: string; destination: string }
  | { status: "failed"; kind: FileKind; title: string; reason: string };

const ICONS: Record<FileKind, typeof FileText> = {
  folder: FolderArchive,
  music: Music,
  video: Video,
  picture: ImageIcon,
  pdf: FileText,
  excel: FileSpreadsheet,
};

export function HolographicPreviewCard({
  state,
  onDismiss,
}: {
  state: PreviewState;
  onDismiss: () => void;
}) {
  const kind = state.status === "saved" ? state.file.kind : state.kind;
  const title = state.status === "saved" ? state.file.title : state.title;
  const Icon = ICONS[kind];

  return (
    <aside
      aria-label="File preview"
      className="glass glow-persona animate-in fade-in slide-in-from-right-4 relative w-full max-w-xs overflow-hidden rounded-2xl p-4 duration-300"
    >
      <div
        aria-hidden
        className="apex-motion pointer-events-none absolute inset-x-0 top-0 h-full bg-linear-to-b from-transparent via-persona/10 to-transparent"
        style={{ animation: "apex-scan 3.2s linear infinite" }}
      />
      <div className="relative flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-persona/15 text-persona">
          <Icon className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] tracking-[0.2em] text-persona uppercase">{KIND_LABELS[kind]}</p>
          <p className="truncate text-sm font-medium">{title}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss preview"
          className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="relative mt-3">
        {state.status === "creating" && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Preparing and saving…
          </p>
        )}
        {state.status === "failed" && (
          <p className="flex items-start gap-2 text-xs text-destructive">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {state.reason}
          </p>
        )}
        {state.status === "saved" && (
          <div className="space-y-3">
            {state.file.kind === "picture" && (
              <img src={state.url} alt={state.file.title} className="aspect-square w-full rounded-xl object-cover" />
            )}
            {state.file.kind === "video" && (
              <video src={state.url} controls muted loop playsInline className="w-full rounded-xl" />
            )}
            {state.file.kind === "music" && <audio src={state.url} controls className="h-9 w-full" />}
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate">{state.file.filename}</span>
              <span className="shrink-0">{formatSize(state.file.blob.size)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs text-persona">Saved to {state.destination}</span>
              <button
                type="button"
                onClick={() => downloadBlob(state.file.blob, state.file.filename)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs transition-colors hover:bg-accent"
              >
                <Save className="size-3.5" /> Save again
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
