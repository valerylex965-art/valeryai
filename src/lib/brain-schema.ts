import { z } from "zod";

export const PERSONAS = ["valery", "lex"] as const;
export type Persona = (typeof PERSONAS)[number];

export const BRANDS = ["bmw", "mercedes", "vw"] as const;
export type Brand = (typeof BRANDS)[number];

export const CONSENTS = ["stitch", "ozow", "bank", "cipc"] as const;
export type ConsentId = (typeof CONSENTS)[number];

export const FILE_KINDS = ["none", "folder", "music", "video", "picture", "pdf", "excel"] as const;
export type FileKind = Exclude<(typeof FILE_KINDS)[number], "none">;

export const LANGUAGES = [
  { code: "en-ZA", label: "English (SA)" },
  { code: "zu-ZA", label: "isiZulu" },
  { code: "xh-ZA", label: "isiXhosa" },
  { code: "st-ZA", label: "Sesotho" },
  { code: "tn-ZA", label: "Setswana" },
  { code: "nso-ZA", label: "Sepedi" },
  { code: "af-ZA", label: "Afrikaans" },
  { code: "pt-AO", label: "Português (Angola)" },
  { code: "pt-MZ", label: "Português (Moçambique)" },
] as const;
export type LanguageCode = (typeof LANGUAGES)[number]["code"];
const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]];

export const brainReplySchema = z.object({
  reply: z.string(),
  mood: z.enum(["neutral", "empathy", "focus", "confirm"]),
  file: z.object({
    kind: z.enum(FILE_KINDS),
    title: z.string(),
    body: z.string(),
    rows: z.array(z.array(z.string())),
    files: z.array(z.object({ name: z.string(), content: z.string() })),
  }),
  vehicle: z.object({
    command: z.enum(["none", "start", "stop", "lock", "unlock", "locate"]),
    brand: z.enum(["none", ...BRANDS]),
  }),
});
export type BrainReply = z.infer<typeof brainReplySchema>;
export type FileSpec = BrainReply["file"];
export type Mood = BrainReply["mood"];

export const brainInputSchema = z.object({
  persona: z.enum(PERSONAS),
  language: z.enum(LANGUAGE_CODES),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(16),
  image: z
    .string()
    .max(900_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/)
    .nullable(),
  vehicles: z.array(z.enum(BRANDS)).max(3),
  consents: z.array(z.enum(CONSENTS)).max(4),
});
export type BrainInput = z.infer<typeof brainInputSchema>;

export type BrainResult = { ok: true; reply: BrainReply } | { ok: false; error: string };

/** Strict JSON schema mirror of brainReplySchema (every property required). */
export const BRAIN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "mood", "file", "vehicle"],
  properties: {
    reply: { type: "string" },
    mood: { type: "string", enum: ["neutral", "empathy", "focus", "confirm"] },
    file: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "title", "body", "rows", "files"],
      properties: {
        kind: { type: "string", enum: [...FILE_KINDS] },
        title: { type: "string" },
        body: { type: "string" },
        rows: { type: "array", items: { type: "array", items: { type: "string" } } },
        files: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "content"],
            properties: { name: { type: "string" }, content: { type: "string" } },
          },
        },
      },
    },
    vehicle: {
      type: "object",
      additionalProperties: false,
      required: ["command", "brand"],
      properties: {
        command: { type: "string", enum: ["none", "start", "stop", "lock", "unlock", "locate"] },
        brand: { type: "string", enum: ["none", ...BRANDS] },
      },
    },
  },
};

export function buildInstructions(input: Pick<BrainInput, "persona" | "language" | "vehicles" | "consents">) {
  const language = LANGUAGES.find((l) => l.code === input.language)?.label ?? "English (SA)";
  const who =
    input.persona === "valery"
      ? "You are VALERY, the female face of APEX SOVEREIGN OS: warm, poised, loyal, with sovereign executive presence."
      : "You are LEX, the male face of APEX SOVEREIGN OS: calm, precise, analytical and loyal.";
  return [
    who,
    `Reply in ${language}. If the user clearly speaks another of these languages, answer in that one: ${LANGUAGES.map((l) => l.label).join(", ")}.`,
    "Your reply is spoken aloud: at most about 60 words, plain sentences, no markdown, no lists, no emojis.",
    "Never mention AI models, providers or how you work inside.",
    "FILES: when the user asks you to fetch, make or save a folder, music track, video clip, picture, PDF report or Excel spreadsheet, set file.kind and file.title. For pdf put the full report text in file.body (up to 400 words). For excel put a header row and data rows in file.rows. For folder put 2 to 6 text files in file.files. For music, video and picture put a short mood description in file.body. The file is saved to the device automatically, so say it is saved. Otherwise use kind none with empty title, body, rows and files.",
    `VEHICLES linked in the vault: ${input.vehicles.length ? input.vehicles.join(", ") : "none"}. When the user asks to start, stop, lock, unlock or locate a linked BMW, Mercedes-Benz or VW, set vehicle.command and vehicle.brand. If that brand is not linked, keep command none and brand none and ask them to link it behind the gear icon.`,
    `FINANCE AND GOVERNMENT consents granted: ${input.consents.length ? input.consents.join(", ") : "none"}. You cannot read bank accounts or official records yourself; they are only reachable through the user's own authorised middleware. Without consent, ask them to grant it in the vault. Never invent balances, transactions or records.`,
    "CAMERA: an attached image is the live camera frame. Describe or analyse it only when asked.",
    "mood: empathy when the user shares feelings, focus for analysis, confirm when you carry out a command, otherwise neutral.",
  ].join("\n");
}
