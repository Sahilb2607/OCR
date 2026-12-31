
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";

import {
  defineAgent,
  cli,
  WorkerOptions,
  voice,
  inference,
} from "@livekit/agents";

import * as openai from "@livekit/agents-plugin-openai";

import { fileURLToPath } from "node:url";

import { routeUserMessage } from "./graph/router.graph.js";

import {
  runDatabaseGraph,
  resumeDatabaseGraph,
} from "./graph/database.graph.js";

import { searchInternet } from "./tavily.service.js";

import { SYSTEM_INSTRUCTIONS } from "./instructions.js";

import connectDB from "../config/connectDB.js";

dotenv.config();

// ======================================
// 1. WEB SEARCH DETECTION
// ======================================

const currentInformationPattern =
  /\b(current|currently|latest|recent|newest|today|tonight|tomorrow|yesterday|now|this week|this month|this year|upcoming|next week|next month|as of|real[- ]time|live|weather|forecast|temperature|news|updates?|availability|exchange rates?|prices?|versions?)\b/i;

const ocrDataPattern =
  /\b(documents?|uploaded|passport|pan card|aadhaar|database|delete|update|change|status|extracted fields?|ocr records?)\b/i;

function shouldUseWebSearch(userText) {

  const isCurrentInformation =
    currentInformationPattern.test(userText);

  const isOCRQuery =
    ocrDataPattern.test(userText);

  console.log("[Web Search Debug]", {
    userText,
    isCurrentInformation,
    isOCRQuery,
  });

  return isCurrentInformation && !isOCRQuery;
}

// ======================================
// 2. CONFIRMATION DETECTION
// ======================================

function normalizeConfirmation(message) {

  return String(message || "")
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ");
}

function getConfirmationDecision(message) {

  const text = normalizeConfirmation(message);

  const affirmativeResponses = [
    "yes",
    "yeah",
    "yep",
    "sure",
    "confirm",
    "confirmed",
    "go ahead",
    "proceed",
    "do it",
    "yes please",
    "please proceed",
    "please do it",
    "apply changes",
    "yes delete",
    "yes delete them",
    "yes update",
    "yes update them",
    "yes confirm",
    "yes proceed",
  ];

  const negativeResponses = [
    "no",
    "nope",
    "cancel",
    "cancel it",
    "cancel operation",
    "cancel deletion",
    "cancel update",
    "stop",
    "don't do it",
    "do not do it",
    "not now",
    "never mind",
    "nevermind",
    "no cancel",
    "no thanks",
  ];

  if (affirmativeResponses.includes(text)) {
    return true;
  }

  if (negativeResponses.includes(text)) {
    return false;
  }

  return null;
}

// ======================================
// 3. INTERRUPT HELPER
// ======================================

function getInterruptValue(graphResult) {

  return graphResult?.__interrupt__?.[0]?.value ?? null;
}

// ======================================
// 4. FORMAT BACKEND RESPONSE
// ======================================

function createBackendInstructions(
  heading,
  data,
  extra = ""
) {

  return `
${SYSTEM_INSTRUCTIONS}

========================================
BACKEND WORKFLOW RESULT
========================================

${heading}

${JSON.stringify(data, null, 2)}

${extra}

IMPORTANT:

The backend has already handled the requested workflow.

Use the actual result above to answer the user.

Do not execute the operation again.

Do not invent database records or counts.

Do not expose internal MongoDB IDs.

Give a concise, natural response.
`;
}

// ======================================
// 5. LIVEKIT AGENT
// ======================================

export default defineAgent({

  entry: async (ctx) => {

    console.log("LiveKit OCR agent started");

    await connectDB();

    console.log("MongoDB connected successfully");

    // ----------------------------------
    // Shared state for confirmation
    // ----------------------------------

    let pendingDatabaseThreadId = null;

    let pendingOperation = null;

    let requestInProgress = false;
    let textChatHistory = [];

    // ==================================
    // 6. SHARED REQUEST HANDLER
    // ==================================

    async function handleUserRequest(userText) {

      console.log(
        "[Agent] Processing request:",
        userText
      );

      if (!userText.trim()) {
        return `
The user sent an empty message.
Ask them to provide a message.
`;
      }

      // ==================================
      // A. HANDLE PENDING CONFIRMATION
      // ==================================

      if (pendingDatabaseThreadId) {

        const decision =
          getConfirmationDecision(userText);

        if (decision === null) {

          console.log(
            "[Agent] Confirmation not understood"
          );

          return `
A database operation is waiting for confirmation.

The user's response is not a clear yes or no.

Do not execute the operation.

Ask the user to say yes to confirm
or no to cancel.
`;
        }

        const threadId = pendingDatabaseThreadId;

        console.log("[Agent] Resuming database graph:", {
          threadId,
          approved: decision,
        });

        try {

          const graphResult =
            await resumeDatabaseGraph(
              threadId,
              decision
            );

          console.log(
            "[Agent] Resumed graph:",
            graphResult
          );

          const interruptData =
            getInterruptValue(graphResult);

          // Still waiting for confirmation.
          if (interruptData !== null) {

            return createBackendInstructions(
              "The operation is still awaiting confirmation.",
              interruptData,
              "Ask the user for clear confirmation."
            );
          }

          // Graph finished.
          pendingDatabaseThreadId = null;
          pendingOperation = null;

          console.log(
            "[Agent] Database operation completed"
          );

          return createBackendInstructions(
            "FINAL DATABASE OPERATION RESULT",
            graphResult.result,
            `
Explain the actual result.

For deletion, report deletedCount.

For updates, report modifiedCount.

If the operation was cancelled,
tell the user no changes were made.

Never claim success without successful database results.
`
          );

        } catch (error) {

          console.error(
            "[Agent] Resume error:",
            error
          );

          pendingDatabaseThreadId = null;
          pendingOperation = null;

          return `
The database confirmation workflow failed.

Do not claim the operation succeeded.

Tell the user that the operation could not be completed.

Error:
${error.message}
`;
        }
      }

      // ==================================
      // B. ROUTER
      // ==================================

      let routingResult;

      try {

        routingResult =
          await routeUserMessage(userText);

        console.log(
          "[Agent] Router result:",
          routingResult
        );

      } catch (error) {

        console.error(
          "[Agent] Router error:",
          error
        );

        return `
The request router failed.

Do not execute database operations.

Tell the user that request classification failed
and ask them to try again.

Error:
${error.message}
`;
      }

      // ==================================
      // C. DATABASE REQUEST
      // ==================================

      if (routingResult.intent === "database") {

        console.log(
          "[Agent] Database request detected"
        );

        const threadId = randomUUID();

        try {

          const graphResult =
            await runDatabaseGraph(
              userText,
              threadId
            );

          console.log(
            "[Agent] Database graph result:",
            graphResult
          );

          const interruptData =
            getInterruptValue(graphResult);

          // --------------------------------
          // Mutation requires confirmation
          // --------------------------------

          if (interruptData !== null) {

            pendingDatabaseThreadId = threadId;

            pendingOperation =
              interruptData.operation;

            console.log(
              "[Agent] Confirmation required:",
              pendingOperation
            );

            return createBackendInstructions(
              "DATABASE MUTATION PREVIEW",
              interruptData,
              `
Nothing has been updated or deleted yet.

Explain the preview.

For deletion, tell the user how many
documents will be deleted.

For updates, explain the proposed changes.

Ask the user to say yes to confirm
or no to cancel.

Do not claim the operation has happened.
`
            );
          }

          // --------------------------------
          // Normal database result
          // --------------------------------

          console.log(
            "[Agent] Database read completed"
          );

          return createBackendInstructions(
            "DATABASE READ RESULT",
            graphResult.result,
            `
Answer using the actual returned documents,
counts or statistics.

If documents are empty, clearly say no
matching documents were found.
`
          );

        } catch (error) {

          console.error(
            "[Agent] Database graph error:",
            error
          );

          return `
The database workflow failed.

Do not invent a result.

Do not claim that anything was deleted or updated.

Tell the user the request could not be completed.

Error:
${error.message}
`;
        }
      }

      // ==================================
      // D. NORMAL REQUEST
      // ==================================

      console.log(
        "[Agent] Normal request detected"
      );

      // ==================================
      // E. INTERNET SEARCH
      // ==================================

      if (shouldUseWebSearch(userText)) {

        console.log(
          "[Agent] Current information detected"
        );

        try {

          console.log(
            "[Agent] Searching Tavily..."
          );

          const searchResult =
            await searchInternet(userText);

          console.log(
            "[Agent] Tavily result:",
            {
              success: searchResult.success,
              count: searchResult.results?.length || 0,
            }
          );

          if (searchResult.success) {

            return createBackendInstructions(
              "INTERNET SEARCH RESULTS",
              searchResult.results,
              `
Answer the user's original question
using the search results.

Do not invent facts.

Mention uncertainty if the results are insufficient.
`
            );
          }

          return `
An internet search was attempted but failed.

Do not invent current information.

Tell the user that current information
could not be verified.

Error:
${searchResult.error || "Unknown search error"}
`;

        } catch (error) {

          console.error(
            "[Agent] Tavily error:",
            error
          );

          return `
Internet search failed.

Do not invent current information.

Tell the user current information
could not be verified.
`;
        }
      }

      // ==================================
      // F. GENERAL CONVERSATION
      // ==================================

      return `
${SYSTEM_INSTRUCTIONS}

The router classified this request as NORMAL.

Router reason:
${routingResult.reason}

Answer the user's original message normally.

Do not access the OCR database.
`;
    }

    async function generateTextReply(userText, instructions) {
      const model = process.env.TEXT_MODEL;
      if (!model) {
        throw new Error("TEXT_MODEL is missing in .env");
      }

      const baseUrl = (
        process.env.OLLAMA_BASE_URL ||
        process.env.OLLAMA_HOST ||
        "http://127.0.0.1:11434/v1"
      ).replace(/\/+$/, "");
      const apiUrl = baseUrl.endsWith("/v1")
        ? baseUrl
        : `${baseUrl}/v1`;

      const response = await fetch(`${apiUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer ollama",
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: SYSTEM_INSTRUCTIONS,
            },
            ...textChatHistory,
            {
              role: "system",
              content: instructions,
            },
            {
              role: "user",
              content: userText,
            },
          ],
          temperature: 0.2,
          stream: false,
        }),
      });

      if (!response.ok) {
        throw new Error(`Text model request failed with status ${response.status}`);
      }

      const result = await response.json();
      const answer = String(
        result.choices?.[0]?.message?.content || ""
      ).trim();
      if (!answer) {
        throw new Error("Text model returned an empty response");
      }

      textChatHistory.push(
        { role: "user", content: userText },
        { role: "assistant", content: answer },
      );
      if (textChatHistory.length > 20) {
        textChatHistory.splice(0, textChatHistory.length - 20);
      }

      return answer;
    }

    // ======================================
    // 7. CREATE AGENT
    // ======================================

    const agent = new voice.Agent({
      instructions: SYSTEM_INSTRUCTIONS,
    });

    // ======================================
    // 8. VOICE INPUT HANDLER
    // ======================================

    agent.onUserTurnCompleted = async (
      chatCtx,
      newMessage
    ) => {

      const userText =
        newMessage.textContent || "";

      console.log(
        "[Agent] Voice message received:",
        userText
      );

      if (requestInProgress) {
        console.warn(
          "[Agent] Another request is processing"
        );
        return;
      }

      requestInProgress = true;

      try {

        const instructions =
          await handleUserRequest(userText);

        // Inject backend result into the current
        // voice conversation before LLM generation.

        chatCtx.addMessage({
          role: "system",
          content: instructions,
        });

        console.log(
          "[Agent] Voice context updated successfully"
        );

      } catch (error) {

        console.error(
          "[Agent] Voice handler error:",
          error
        );

        chatCtx.addMessage({
          role: "system",
          content: `
The request failed.

Do not invent a result.

Tell the user that the request could not be completed.
`,
        });

      } finally {

        requestInProgress = false;
      }
    };

    // ======================================
    // 9. CREATE SESSION
    // ======================================

    const session = new voice.AgentSession({

      stt: new inference.STT({
        model: "deepgram/nova-3",
        language: "en",
      }),

      llm: new openai.LLM({

        model: process.env.TEXT_MODEL,

        baseURL:
          process.env.OLLAMA_BASE_URL ||
          process.env.OLLAMA_HOST ||
          "http://127.0.0.1:11434/v1",

        apiKey: "ollama",

        temperature: 0.2,
      }),

      tts: new inference.TTS({

        model: "cartesia/sonic-3",

        voice: "9626c31c-bec5-4cca-baa8-f8ba9e84c8bc",
      }),
    });

    // ======================================
    // 10. TEXT INPUT HANDLER
    // ======================================

    let sessionReady = false;
    const queuedTextInputs = [];

    const customTextInputHandler = async (
      sessionInstance,
      event
    ) => {
      const userText = String(event.text || "").trim();

      if (!userText) return;

      if (!sessionReady) {
        queuedTextInputs.push({
          text: userText,
          participantIdentity: event.participantIdentity,
        });
        console.info("[Agent] Queued text until session startup completes");
        return;
      }

      console.log("[Agent] TEXT INPUT RECEIVED:", userText);

      if (requestInProgress) {
        console.warn("[Agent] Request already processing");
        return;
      }

      requestInProgress = true;

      try {
        sessionInstance.interrupt();

        const instructions = await handleUserRequest(userText);

        console.log("[Agent] Backend processing completed");

        const answer = await generateTextReply(userText, instructions);
        sessionInstance.history.addMessage({
          role: "user",
          content: userText,
        });
        sessionInstance.history.addMessage({
          role: "assistant",
          content: answer,
        });

        await ctx.room.localParticipant.sendText(answer, {
          topic: "lk.transcription",
          destinationIdentities: event.participantIdentity
            ? [event.participantIdentity]
            : undefined,
        });

        console.log("[Agent] Text reply sent");
      } catch (error) {
        console.error("[Agent] Text handler error:", error);

        try {
          await ctx.room.localParticipant.sendText(
            "Sorry, I couldn't complete that request. Please try again.",
            {
              topic: "lk.transcription",
              destinationIdentities: event.participantIdentity
                ? [event.participantIdentity]
                : undefined,
            },
          );
        } catch (replyError) {
          console.error(
            "[Agent] Unable to send text handler fallback:",
            replyError
          );
        }
      } finally {
        requestInProgress = false;
      }
    };

    // ======================================
    // 11. VOICE EVENTS
    // ======================================

    session.on(
      voice.AgentSessionEventTypes.UserInputTranscribed,
      (event) => {

        console.info(
          "[Agent] Speech recognized:",
          {
            final: event.isFinal,
            transcript: event.transcript,
          }
        );
      }
    );

    session.on(
      voice.AgentSessionEventTypes.AgentStateChanged,
      (event) => {

        console.info(
          "[Agent] State:",
          event.newState
        );
      }
    );

    session.on(
      voice.AgentSessionEventTypes.Error,
      ({ error, source }) => {

        console.error(
          "[Agent] Session error:",
          {
            source: source?.constructor.name,
            message: error.message,
          }
        );
      }
    );

    // ======================================
    // 12. START SESSION
    // ======================================

    await session.start({

      agent,

      room: ctx.room,

      inputOptions: {

        textEnabled: true,

        // THIS IS THE MAIN FIX FOR TYPED CHAT.
        textInputCallback: customTextInputHandler,
      },

      outputOptions: {

        transcriptionEnabled: true,

        syncTranscription: true,
      },
    });

    sessionReady = true;
    for (const event of queuedTextInputs.splice(0)) {
      await customTextInputHandler(session, event);
    }

    console.log(
      "OCR Voice Assistant connected successfully"
    );
  },
});

// ======================================
// 13. RUN WORKER
// ======================================

cli.runApp(
  new WorkerOptions({

    agent: fileURLToPath(import.meta.url),

    agentName:
      process.env.LIVEKIT_AGENT_NAME ||
      "ocr-voice-agent",
  })
);
