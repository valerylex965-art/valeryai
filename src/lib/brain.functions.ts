import { createServerFn } from "@tanstack/react-start";

import { brainInputSchema } from "./brain-schema";
import { think } from "./brain.server";

export const askBrain = createServerFn({ method: "POST" })
  .inputValidator((data) => brainInputSchema.parse(data))
  .handler(async ({ data }) => think(data));
