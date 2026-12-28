import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamResponse,
} from "@lovable.dev/ai-gateway";

import {
  BRAIN_JSON_SCHEMA,
  brainReplySchema,
  buildInstructions,
  type BrainInput,
  type BrainResult,
} from "./brain-schema";
import { partialReply } from "./brain-stream";

export async function think(input: BrainInput, onText?: (text: string) => void, signal?: AbortSignal): Promise<BrainResult> {
  const lastIndex = input.messages.length - 1;
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: buildInstructions(input),
      reasoning: { effort: "low" },
      text: {
        format: { type: "json_schema", name: "apex_reply", schema: BRAIN_JSON_SCHEMA, strict: true },
      },
      input: input.messages.map((message, index) =>
        index === lastIndex && input.image && message.role === "user"
          ? {
              role: "user" as const,
              content: [
                { type: "input_text" as const, text: message.content },
                { type: "input_image" as const, image_url: input.image, detail: "auto" as const },
              ],
            }
          : { role: message.role, content: message.content },
      ),
    }, signal ? { signal } : {});

    let text = "";
    let completed = false;
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        text += event.delta;
        onText?.(partialReply(text));
      }
      if (event.type === "response.completed") completed = true;
    }

    if (!completed) return { ok: false, error: "The reply was interrupted. Please try again." };
    const parsed = brainReplySchema.safeParse(JSON.parse(text));
    if (!parsed.success) {
      console.error("Brain returned an unexpected shape", parsed.error.message);
      return { ok: false, error: "I lost my train of thought. Please ask me again." };
    }
    return { ok: true, reply: parsed.data };
  } catch (error) {
    if (error instanceof PaymentRequiredError) {
      return { ok: false, error: "The AI service needs more workspace credits. Please top up to continue." };
    }
    if (error instanceof RateLimitError) {
      return { ok: false, error: "I am handling too much at once. Give me a moment and ask again." };
    }
    if (error instanceof GatewayError) {
      console.error("Brain gateway error", error.code, error.httpStatus, error.message);
    } else {
      console.error("Brain failure", error);
    }
    return { ok: false, error: "I could not reach my reasoning core. Please try again." };
  }
}
