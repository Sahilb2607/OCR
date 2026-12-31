
const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

function getOllamaUrl() {
  const url =
    process.env.OLLAMA_HOST ||
    process.env.OLLAMA_BASE_URL ||
    DEFAULT_OLLAMA_URL;

  return url.replace(/\/v1\/?$/, "").replace(/\/$/, "");
}

function getDatabaseIntent(text) {
  const value = text.toLowerCase().trim();

  const databasePatterns = [
    /\b(my|all|uploaded|stored|saved)\s+(ocr\s+)?documents?\b/i,
    /\bhow many\b.*\b(documents?|records?|pan cards?|aadhaar|passports?)\b/i,
    /\b(show|list|find|fetch|display|get|search|retrieve)\b.*\b(documents?|records?|pan cards?|aadhaar|passports?)\b/i,
    /\b(delete|remove|erase)\b.*\b(documents?|records?|pan cards?|aadhaar|passports?)\b/i,
    /\b(update|change|modify|edit)\b.*\b(documents?|records?|status|document type|extracted fields?)\b/i,
    /\b(document|ocr)\s+(count|statistics|stats|history|records?)\b/i,
    /\b(extracted|stored)\s+(fields?|data|information)\b/i,
    /\b(database|mongodb|ocr history)\b/i,
    /\b(pan card|aadhaar|passport)\b.*\b(uploaded|stored|saved|database|record)\b/i,
    /\b(uploaded|stored|saved)\b.*\b(pan card|aadhaar|passport)\b/i,
  ];

  return databasePatterns.some((pattern) => pattern.test(value));
}

function getNormalIntent(text) {
  const value = text.toLowerCase().trim();

  const generalPatterns = [
    /^(hi|hello|hey|good morning|good evening)\b/,
    /\b(what is|who is|explain|teach me|tell me about)\b/,
    /\b(how does|how do|why does|why do)\b/,
  ];

  return generalPatterns.some((pattern) => pattern.test(value));
}

async function askOllama(text) {
  const model = process.env.TEXT_MODEL;

  if (!model) {
    throw new Error("TEXT_MODEL is missing in .env");
  }

  const response = await fetch(
    `${getOllamaUrl()}/api/chat`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          {
            role: "system",
            content: `
Classify the user's request.

Return ONLY valid JSON:

{
  "intent": "database" or "normal",
  "reason": "short explanation"
}

DATABASE means the user wants to access or modify
their existing OCR MongoDB records.

Examples of database:
- How many documents have I uploaded?
- Show my PAN cards.
- Find my Aadhaar records.
- Delete my failed documents.
- Update the status of my documents.
- Show the name extracted from my passport.

NORMAL means:
- General conversation.
- Programming questions.
- General knowledge.
- Explaining OCR.
- Asking what a PAN card is.
- Internet/current information questions.

Do not classify a general question about documents
as database access unless the user wants their stored records.
`,
          },
          {
            role: "user",
            content: text,
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    throw new Error(
      `Ollama router error: ${response.status}`
    );
  }

  const data = await response.json();

  const parsed = JSON.parse(data.message.content);

  return {
    intent:
      parsed.intent === "database"
        ? "database"
        : "normal",
    reason: parsed.reason || "Ollama classification",
  };
}

export async function routeUserMessage(userText) {
  const text = String(userText || "").trim();

  if (!text) {
    return {
      intent: "normal",
      reason: "Empty message",
    };
  }

  // Deterministic database detection.
  if (getDatabaseIntent(text)) {
    return {
      intent: "database",
      reason: "Database/OCR request detected by rules",
    };
  }

  // Clear general conversation.
  if (getNormalIntent(text)) {
    return {
      intent: "normal",
      reason: "General conversation detected",
    };
  }

  // Ambiguous requests go through Ollama.
  try {
    return await askOllama(text);
  } catch (error) {
    console.error("[Router] Ollama classification failed:", error);

    return {
      intent: "normal",
      reason: "Classification unavailable; defaulted to normal",
    };
  }
}
