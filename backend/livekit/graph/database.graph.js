
import {
  Annotation,
  StateGraph,
  START,
  END,
  MemorySaver,
  interrupt,
  Command,
} from "@langchain/langgraph";

import { manageDocuments } from "../tools.js";

// ======================================
// OLLAMA CONFIGURATION
// ======================================

function getOllamaUrl() {
  const url =
    process.env.OLLAMA_HOST ||
    process.env.OLLAMA_BASE_URL ||
    "http://127.0.0.1:11434";

  return url.replace(/\/v1\/?$/, "").replace(/\/$/, "");
}

// ======================================
// DATABASE STATE
// ======================================

const DatabaseState = Annotation.Root({
  userMessage: Annotation(),

  operation: Annotation(),

  conditions: Annotation(),

  page: Annotation(),

  limit: Annotation(),

  sortBy: Annotation(),

  sortOrder: Annotation(),

  updates: Annotation(),

  confirmed: Annotation(),

  previewIds: Annotation(),

  preview: Annotation(),

  result: Annotation(),

  error: Annotation(),
});

// ======================================
// PARSE DATABASE REQUEST
// ======================================

async function generateDatabasePlan(userMessage) {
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
You are a MongoDB OCR document query planner.

Convert the user's natural-language request into
a database operation.

Return ONLY valid JSON.

SUPPORTED OPERATIONS:

1. find
2. count
3. stats
4. update
5. delete

ALLOWED FILTER FIELDS:

- _id
- status
- documentType
- createdAt
- updatedAt
- fields.key
- fields.value

ALLOWED OPERATORS:

- eq
- ne
- contains
- gt
- gte
- lt
- lte

VALID STATUSES:

- processing
- complete
- failed

ALLOWED SORT FIELDS:

- createdAt
- updatedAt
- documentType
- status

SORT ORDER:

- asc
- desc

OUTPUT FORMAT:

{
  "operation": "find",
  "conditions": [],
  "page": 1,
  "limit": 10,
  "sortBy": "createdAt",
  "sortOrder": "desc",
  "updates": []
}

CONDITION FORMAT:

{
  "field": "documentType",
  "operator": "eq",
  "value": "PAN"
}

UPDATE FORMAT:

{
  "field": "status",
  "value": "complete"
}

EXTRACTED FIELD UPDATE FORMAT:

{
  "field": "fields.value",
  "fieldKey": "name",
  "value": "John"
}

IMPORTANT RULES:

1. Use "count" when the user asks how many records.
2. Use "stats" for statistics or breakdowns.
3. Use "find" when the user wants to see documents.
4. Use "delete" when the user requests deletion.
5. Use "update" when the user requests modification.
6. Use AND logic for multiple conditions.
7. Never invent MongoDB IDs.
8. Never invent filter values.
9. For "all documents", use find with empty conditions.
10. For "all PAN cards", use:
    documentType eq PAN.
11. For failed documents, use:
    status eq failed.
12. For documents with a particular extracted field,
    use fields.key.
13. For an extracted value search, use fields.value.
14. For updates, put every requested change in updates.
15. For an update to an extracted value, always
    provide fieldKey.
16. If the user doesn't mention pagination, use page 1
    and limit 10.
17. If the user doesn't mention sorting, use createdAt desc.
18. If the user requests deletion or update without
    specifying a sufficiently clear target, do not
    invent conditions. Return the operation with
    empty conditions so the backend can reject it.
19. Do not return explanations outside JSON.

EXAMPLES:

User: How many documents have I uploaded?

{
  "operation": "count",
  "conditions": [],
  "updates": []
}

User: Show my PAN cards.

{
  "operation": "find",
  "conditions": [
    {
      "field": "documentType",
      "operator": "eq",
      "value": "PAN"
    }
  ],
  "page": 1,
  "limit": 10,
  "sortBy": "createdAt",
  "sortOrder": "desc",
  "updates": []
}

User: Delete failed documents.

{
  "operation": "delete",
  "conditions": [
    {
      "field": "status",
      "operator": "eq",
      "value": "failed"
    }
  ],
  "updates": []
}

User: Update failed documents to complete.

{
  "operation": "update",
  "conditions": [
    {
      "field": "status",
      "operator": "eq",
      "value": "failed"
    }
  ],
  "updates": [
    {
      "field": "status",
      "value": "complete"
    }
  ]
}

User: Change the name extracted from my PAN card to Rahul.

{
  "operation": "update",
  "conditions": [
    {
      "field": "documentType",
      "operator": "eq",
      "value": "PAN"
    }
  ],
  "updates": [
    {
      "field": "fields.value",
      "fieldKey": "name",
      "value": "Rahul"
    }
  ]
}
`,
          },

          {
            role: "user",
            content: userMessage,
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    throw new Error(
      `Database planner error: ${response.status}`
    );
  }

  const data = await response.json();

  return JSON.parse(data.message.content);
}

// ======================================
// PLAN NODE
// ======================================

async function queryBuilder(state) {
  console.log(
    "[DatabaseGraph] Building database plan:",
    state.userMessage
  );

  const plan = await generateDatabasePlan(
    state.userMessage
  );

  const validOperations = [
    "find",
    "count",
    "stats",
    "update",
    "delete",
  ];

  if (!validOperations.includes(plan.operation)) {
    throw new Error("Invalid database operation generated");
  }

  if (!Array.isArray(plan.conditions)) {
    throw new Error("Invalid database conditions");
  }

  if (!Array.isArray(plan.updates)) {
    plan.updates = [];
  }

  console.log(
    "[DatabaseGraph] Generated plan:",
    plan
  );

  return {
    operation: plan.operation,

    conditions: plan.conditions,

    page: plan.page || 1,

    limit: plan.limit || 10,

    sortBy: plan.sortBy || "createdAt",

    sortOrder: plan.sortOrder || "desc",

    updates: plan.updates,

    confirmed: false,

    previewIds: [],

    preview: null,

    result: null,

    error: null,
  };
}

// ======================================
// READ DATABASE NODE
// ======================================

async function executeRead(state) {
  console.log(
    "[DatabaseGraph] Executing read:",
    state.operation
  );

  const result = await manageDocuments({
    operation: state.operation,

    conditions: state.conditions,

    page: state.page,

    limit: state.limit,

    sortBy: state.sortBy,

    sortOrder: state.sortOrder,
  });

  return {
    result,
  };
}

// ======================================
// MUTATION PREVIEW NODE
// ======================================

async function prepareMutation(state) {
  console.log(
    "[DatabaseGraph] Preparing mutation:",
    state.operation
  );

  // Preview only. Nothing is modified here.
  const preview = await manageDocuments({
    operation: state.operation,

    conditions: state.conditions,

    updates: state.updates,

    confirmed: false,
  });

  if (!preview.success) {
    return {
      result: preview,
      confirmed: false,
    };
  }

  if (!preview.confirmationRequired) {
    return {
      result: preview,
      confirmed: false,
    };
  }

  console.log(
    "[DatabaseGraph] Waiting for confirmation:",
    preview
  );

  // Execution pauses here.
  // LangGraph stores the state using thread_id.
  const approval = interrupt({
    type: "database_confirmation",

    operation: state.operation,

    message:
      state.operation === "delete"
        ? "The following documents will be deleted."
        : "The following documents will be updated.",

    matchedCount: preview.matchedCount,

    previewIds: preview.previewIds,

    preview: preview.preview,
  });

  if (!approval || approval.approved !== true) {
    return {
      confirmed: false,

      result: {
        success: true,

        operation: state.operation,

        cancelled: true,

        deletedCount: 0,

        modifiedCount: 0,

        message: "The operation was cancelled. No changes were made.",
      },
    };
  }

  return {
    confirmed: true,

    preview,

    previewIds: preview.previewIds,
  };
}

// ======================================
// EXECUTE CONFIRMED MUTATION
// ======================================

async function executeMutation(state) {
  console.log(
    "[DatabaseGraph] Executing confirmed operation:",
    state.operation
  );

  const result = await manageDocuments({
    operation: state.operation,

    conditions: state.conditions,

    updates: state.updates,

    confirmed: true,

    previewIds: state.previewIds,
  });

  console.log(
    "[DatabaseGraph] Mutation result:",
    result
  );

  return {
    result,
  };
}

// ======================================
// ROUTING AFTER PLAN
// ======================================

function routeAfterPlan(state) {
  if (
    state.operation === "update" ||
    state.operation === "delete"
  ) {
    return "prepareMutation";
  }

  return "executeRead";
}

// ======================================
// ROUTING AFTER PREVIEW
// ======================================

function routeAfterPreview(state) {
  return state.confirmed
    ? "executeMutation"
    : "end";
}

// ======================================
// BUILD LANGGRAPH
// ======================================

const workflow = new StateGraph(DatabaseState)

  .addNode("queryBuilder", queryBuilder)

  .addNode("executeRead", executeRead)

  .addNode("prepareMutation", prepareMutation)

  .addNode("executeMutation", executeMutation)

  .addEdge(START, "queryBuilder")

  .addConditionalEdges(
    "queryBuilder",
    routeAfterPlan,
    {
      prepareMutation: "prepareMutation",
      executeRead: "executeRead",
    }
  )

  .addEdge("executeRead", END)

  .addConditionalEdges(
    "prepareMutation",
    routeAfterPreview,
    {
      executeMutation: "executeMutation",
      end: END,
    }
  )

  .addEdge("executeMutation", END);

// ======================================
// CHECKPOINTER
// ======================================

const checkpointer = new MemorySaver();

const databaseGraph = workflow.compile({
  checkpointer,
});

// ======================================
// RUN DATABASE GRAPH
// ======================================

export async function runDatabaseGraph(
  userMessage,
  threadId
) {
  if (!threadId) {
    throw new Error("Database thread ID is required");
  }

  console.log(
    "[DatabaseGraph] Starting:",
    threadId
  );

  const result = await databaseGraph.invoke(
    {
      userMessage,
    },
    {
      configurable: {
        thread_id: threadId,
      },
    }
  );

  return result;
}

// ======================================
// RESUME DATABASE GRAPH
// ======================================

export async function resumeDatabaseGraph(
  threadId,
  approved
) {
  if (!threadId) {
    throw new Error("Database thread ID is required");
  }

  if (typeof approved !== "boolean") {
    throw new Error("Approval must be true or false");
  }

  console.log(
    "[DatabaseGraph] Resuming:",
    {
      threadId,
      approved,
    }
  );

  const result = await databaseGraph.invoke(
    new Command({
      resume: {
        approved,
      },
    }),
    {
      configurable: {
        thread_id: threadId,
      },
    }
  );

  return result;
}
