import { tavily } from "@tavily/core";

let tavilyClient;

function getTavilyClient() {
  if (!process.env.TAVILY_API_KEY) {
    throw new Error("TAVILY_API_KEY is missing in .env");
  }

  if (!tavilyClient) {
    tavilyClient = tavily({
      apiKey: process.env.TAVILY_API_KEY,
    });
  }

  return tavilyClient;
}

export async function searchInternet(query) {
  if (typeof query !== "string" || !query.trim()) {
    throw new Error("Search query is required");
  }

  const cleanQuery = query.trim();

  if (cleanQuery.length > 400) {
    throw new Error("Search query is too long");
  }

  try {
    console.log("[Web Search] Searching:", cleanQuery);

    const client = getTavilyClient();

    const response = await client.search(cleanQuery, {
      searchDepth: "basic",
      maxResults: 5,
      includeAnswer: false,
      includeRawContent: false,
      maxAgeHours: 0,
    });

    const results = (response.results || []).map((item) => ({
      title: item.title,
      url: item.url,
      content: item.content,
      score: item.score,
      publishedDate: item.publishedDate || null,
    }));

    console.log("[Web Search] Search successful:", {
      query: cleanQuery,
      totalResults: results.length,
    });

    return {
      success: true,
      query: response.query,
      responseTime: response.responseTime,
      results,
    };
  } catch (error) {
    console.error("[Web Search] Actual error:", error);

    return {
      success: false,
      query: cleanQuery,
      error: error.message || "Unknown Tavily error",
    };
  }
}
