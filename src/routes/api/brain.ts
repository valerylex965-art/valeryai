import { createFileRoute } from "@tanstack/react-router";
import { brainInputSchema } from "@/lib/brain-schema";
import { think } from "@/lib/brain.server";
import type { BrainEvent } from "@/lib/brain-stream";

export const Route = createFileRoute("/api/brain")({
  server: { handlers: {
    POST: async ({ request }) => {
      // This app has no accounts; accept only same-origin browser requests.
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) return new Response("Forbidden", { status: 403 });
      const input = brainInputSchema.safeParse(await request.json().catch(() => null));
      if (!input.success) return new Response("Invalid message", { status: 400 });
      const encoder = new TextEncoder();
      let disconnected = false;
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          const emit = (event: BrainEvent) => {
            if (!disconnected) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          };
          try {
            const result = await think(input.data, (text) => emit({ type: "text", text }), request.signal);
            emit({ type: "result", result });
          } finally { if (!disconnected) controller.close(); }
        },
        cancel() { disconnected = true; },
      });
      return new Response(body, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
    },
  } },
});