import { describe, expect, it } from "vitest";
import { partialReply, sentenceChunks } from "@/lib/brain-stream";

describe("Immediate streamed conversation", () => {
  it("exposes reply tokens before the full JSON has completed", () => {
    expect(partialReply('{"reply":"Hello Val')).toBe("Hello Val");
  });
  it("holds incomplete escapes and decodes completed escapes", () => {
    expect(partialReply('{"reply":"Hi \\u00')).toBe("Hi ");
    expect(partialReply('{"reply":"Hi \\u00e9\\n\\"friend\\"", "mood":')).toBe('Hi é\n"friend"');
  });
  it("starts the first sentence without waiting for the remaining response", () => {
    expect(sentenceChunks("Hello there. I am still")).toEqual({ chunks: ["Hello there."], rest: "I am still" });
  });
  it("holds trailing punctuation across tokens and flushes the final sentence once", () => {
    expect(sentenceChunks("Hello.")).toEqual({ chunks: [], rest: "Hello." });
    expect(sentenceChunks("Hello. All done", true)).toEqual({ chunks: ["Hello.", "All done"], rest: "" });
  });
});