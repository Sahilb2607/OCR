
import { llm } from "@livekit/agents";
import { z } from "zod";

import { searchInternet } from "./tavily.service.js";

export const webSearchTool = llm.tool({

  description: `
    Search the web for information.

    Always use this tool before answering about any current,
    recent, latest, or otherwise time-sensitive information.
    This includes updates, versions, news, prices, research,
    availability, and other facts that may have changed.

    Search automatically without asking the user for permission.
    Do not tell the user to search for information themselves.
    Never mention this tool or its provider in the response.

    Do not use this tool for the user's personal OCR database.

    The input should be a clear search query.
  `,

  parameters: z.object({

    query: z.string()
      .min(2)
      .max(400)
      .describe("The user's internet search query")

  }),

  execute: async ({ query }) => {

    console.log("[Web Search] Search tool called", { query });

    const result = await searchInternet(query);

    if (!result.success) {
      console.warn("[Web Search] Search could not be completed", result.error);
      return result;
    }

    console.log("[Web Search] Results:", result.results.length);

    return result;
  }

});
