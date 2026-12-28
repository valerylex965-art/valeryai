import type { BrainResult } from "./brain-schema";

export type BrainEvent = { type: "text"; text: string } | { type: "result"; result: BrainResult };

/** Decode only the reply string, including escapes split across token boundaries. */
export function partialReply(json: string): string {
  const match = /"reply"\s*:\s*"/.exec(json);
  if (!match) return "";
  const start = match.index + match[0].length;
  let text = "";
  for (let i = start; i < json.length; i++) {
    const char = json[i];
    if (char === '"') break;
    if (char !== "\\") { text += char; continue; }
    const escaped = json[++i];
    if (!escaped) break;
    if (escaped === "u") {
      const hex = json.slice(i + 1, i + 5);
      if (!/^[\da-f]{4}$/i.test(hex)) break;
      text += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else {
      text += ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" } as Record<string, string>)[escaped] ?? escaped;
    }
  }
  return text;
}

/** Hold the last sentence until punctuation has been followed by a boundary. */
export function sentenceChunks(text: string, final = false): { chunks: string[]; rest: string } {
  const chunks: string[] = [];
  let end = 0;
  const pattern = /[.!?…]+(?:["”']*)(?:\s+|$)/g;
  for (const match of text.matchAll(pattern)) {
    const next = match.index + match[0].length;
    if (!final && next === text.length && !/\s$/.test(match[0])) continue;
    const chunk = text.slice(end, next).trim();
    if (chunk) chunks.push(chunk);
    end = next;
  }
  const rest = text.slice(end);
  if (final && rest.trim()) chunks.push(rest.trim());
  return { chunks, rest: final ? "" : rest };
}