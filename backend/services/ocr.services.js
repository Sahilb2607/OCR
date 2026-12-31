import {
  Annotation,
  StateGraph,
  START,
  END
} from "@langchain/langgraph";

import {
  llm,
  visionModel
} from "../config/ollama.js";

import { validateOutput } from "../utils/validateOutput.js";

const state =Annotation.Root({
  image: Annotation(),
  rawText: Annotation(),
  documentType: Annotation(),
  fields: Annotation(),
  extractionAttempts: Annotation(),
  validationFeedback: Annotation(),
  isComplete: Annotation()
});

const MAX_EXTRACTION_ATTEMPTS = 3;

const extractionFormat = {
  type: "object",
  properties: {
    documentType: { type: "string", minLength: 1 },
    fields: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string", minLength: 1 },
          value: { type: ["string", "null"] }
        },
        required: ["key", "value"],
        additionalProperties: false
      }
    }
  },
  required: ["documentType", "fields"],
  additionalProperties: false
};

const validationFormat = {
  type: "object",
  properties: {
    complete: { type: "boolean" },
    feedback: { type: "string" }
  },
  required: ["complete", "feedback"],
  additionalProperties: false
};

const normalizeDocumentType = (documentType, rawText) => {
  const normalizedType = documentType.trim();

  if (/\bpan\s+card\b|\bpermanent account number\b/i.test(normalizedType)) {
    return "PAN";
  }

  if (/\b(aadhaar|aadhar)(\s+card)?\b/i.test(normalizedType)) {
    return "AADHAAR";
  }

  const hasAadhaarEvidence =
    /\b(aadhaar|aadhar)\b/i.test(rawText) &&
    /\b(unique identification authority of india|uidai)\b/i.test(rawText);

  if (
    /^unknown(?:\s+document)?$/i.test(normalizedType) &&
    hasAadhaarEvidence
  ) {
    return "AADHAAR";
  }

  return normalizedType;
};

const ocrNode = async (state) => {
  const response = await llm.chat({
    model: visionModel,
    options: {
      temperature: 0.2,
      repeat_penalty: 1.15,
      repeat_last_n: 128,
      num_ctx: 8192,
      num_predict: 2048
    },

    messages: [
      {
        role: "user",

        content: `
          Transcribe all readable printed text in the entire image. Scan
          systematically from top to bottom and left to right, covering every
          panel, side, and section. Do not stop after reading the title or
          personal details.

          Include every visible heading, label, value, identifier, date,
          issuer, instruction, and small-print note. Pay particular attention
          to text near the edges and in lower or back sections. Keep each
          label beside its complete value, preserve section boundaries, and
          retain all lines belonging to the same printed text block in order.

          Preserve the text, language, spelling, capitalization, punctuation,
          and number/date formats as shown. Mark only unreadable portions as
          [illegible]. Do not summarize, classify, translate, infer content
          from a QR code or barcode, or omit text because it seems unimportant.
          Do not repeat lines. Return each readable text item once, in reading
          order, and stop when the full image has been transcribed.
        `,

        images: [state.image]
      }
    ],

    stream: false
  });

  const rawText = response.message.content.trim();

  if (!rawText) {
    throw new Error("No text extracted from image");
  }

  return {
    rawText
  };
};

const extractNode = async (state) => {
  const response = await llm.chat({
    model: visionModel,
    format: extractionFormat,
    options: {
      temperature: 0.2,
      repeat_penalty: 1.15,
      repeat_last_n: 128,
      num_ctx: 8192,
      num_predict: 2048
    },

    messages: [
      {
        role: "user",

        content: `
          Classify this document and extract its readable information.

          Inspect the image directly. Use the OCR text below only as a
          secondary aid; compare it with the image and correct transcription
          mistakes. Do not omit a readable value just because it is missing
          from the OCR text.

          Read the entire document from beginning to end. Add a field for
          every distinct readable label and value, including headings,
          identifiers, dates, names, contact details, amounts, issuers,
          registration details, instructions, notices, footnotes, tables, and
          small print. Do not prioritize prominent information or omit text
          because it seems unimportant.

          Set documentType to the document's short, conventional name in
          uppercase. Identify the document from all available evidence,
          prioritizing its stated title, then its purpose, layout, issuing
          organization, and field labels. This is an open-ended classification:
          identify any kind of document; do not restrict the answer to a
          predefined list.
          Do not use a person's name or the issuer alone as the type. Do not
          concatenate OCR words or return a long phrase copied from the text.
          For an Indian Permanent Account Number card, return exactly "PAN",
          not "Income Tax Permanent Account Number" or another expanded title.
          For an Indian Aadhaar identity card, return exactly "AADHAAR".
          When the printed title explicitly names a document, use that
          document's common, concise name. Do not restrict classification to
          familiar document categories; classify any document from its own
          evidence.
          Use "UNKNOWN DOCUMENT" only when the text does not provide enough
          evidence in the image to identify the document.

          Include each distinct printed label and its corresponding value as
          a field. Use a short camelCase key containing only the field label;
          put all extracted content only in value. Never append a value,
          number, or other OCR text to a key. For an unlabeled item, use a
          short key that describes the item. Preserve values as written.
          Include unlabeled but clearly identifiable printed information too.
          Keep each value complete, including every readable continuation
          line in its original order. If a label is readable but its value is
          unreadable, keep the field and use null for its value.
          Before using null or a placeholder, inspect that area again and
          compare it with the OCR text. Preserve readable portions and mark
          only unreadable portions as [illegible]; use null only if the
          entire value remains unreadable after rechecking.
          Do not invent fields that are not visible on this document.
          Do not guess, add explanations, or repeat the same information.

          Before returning, independently scan the entire image and compare
          every readable line and text block with the fields. Each visible
          label and its complete value must be represented; do not mark the
          extraction complete while any readable item is missing. Correct
          transcription mistakes and remove duplicates or inferred details.
          Return only the corrected JSON, without review or reasoning.

          ${state.validationFeedback
            ? `A completeness review found information missing or incorrect. Correct these items and recheck the entire document: ${state.validationFeedback}`
            : ""}

          OCR text:
          ${state.rawText}
        `,
        images: [state.image]
      }
    ],

    stream: false
  });

  let extractedData;

  try {
    extractedData = JSON.parse(response.message.content);
  } catch {
    throw new Error("LLM returned invalid JSON");
  }

  const hasDocumentType =
    typeof extractedData?.documentType === "string" &&
    Boolean(extractedData.documentType.trim());
  const documentType = hasDocumentType
    ? normalizeDocumentType(extractedData.documentType, state.rawText)
    : "Unknown document";

  if (!hasDocumentType) {
    console.warn("LLM omitted document type; using Unknown document");
  }

  return {
    documentType,
    fields: extractedData.fields,
    extractionAttempts: state.extractionAttempts + 1,
    validationFeedback: ""
  };
};

const validateNode = async (state) => {
  let validatedData;

  try {
    validatedData = validateOutput({
      documentType: state.documentType,
      fields: state.fields
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }

    return {
      isComplete: false,
      validationFeedback: `Fix the extraction format: ${error.message}`
    };
  }

  const response = await llm.chat({
    model: visionModel,
    format: validationFormat,
    options: {
      temperature: 0,
      num_ctx: 8192,
      num_predict: 256
    },
    messages: [
      {
        role: "user",
        content: `
          Check whether the extracted document type and fields contain all
          readable information in the entire document. Compare the image and
          OCR transcription line by line, from top to bottom and across every
          page, side, section, table, and small-print area.

          Every distinct readable printed label and its complete value must
          be represented in the fields. Check headings, names, dates, numbers,
          identifiers, issuing authorities, registration details, amounts,
          instructions, notices, footnotes, table entries, and every other
          visible text block. Check all continuation lines and also look for
          incorrect or invented values.
          Treat null, empty, or placeholder values as missing until you
          independently recheck the corresponding image area and OCR text.
          If any part is readable, mark the extraction incomplete and identify
          what must be recovered. Accept null only when the entire value is
          genuinely unreadable.
          Check key/value separation: each key must be only a short field
          label, while all extracted content belongs in value. Treat keys
          containing copied value text or multiple fields as incomplete and
          identify them in feedback.
          Do not treat QR/barcode contents as readable text. Ignore only
          decorative marks and text that is genuinely unreadable.

          Review independently; do not assume the extraction is correct.
          Set complete to true only if the document type is appropriate and
          every readable line is represented accurately. If any readable
          label, value, or continuation line is missing or incorrect, set
          complete to false and identify what must be corrected in feedback.
          When complete is true, feedback must be empty. Do not rewrite fields.
          Return only the requested JSON.

          Current document type and fields:
          ${JSON.stringify({
            documentType: validatedData.documentType,
            fields: validatedData.fields
          })}

          Full OCR transcription:
          ${state.rawText}
        `,
        images: [state.image]
      }
    ],
    stream: false
  });

  let review;
  try {
    review = JSON.parse(response.message.content);
  } catch {
    console.warn(
      "Completeness review returned invalid JSON; requesting another extraction"
    );
    return {
      documentType: validatedData.documentType,
      fields: validatedData.fields,
      isComplete: false,
      validationFeedback:
        "Review the entire image and OCR transcription again and include every readable printed label and value."
    };
  }

  if (
    typeof review?.complete !== "boolean" ||
    typeof review.feedback !== "string"
  ) {
    console.warn(
      "Completeness review returned an invalid result; requesting another extraction"
    );
    return {
      documentType: validatedData.documentType,
      fields: validatedData.fields,
      isComplete: false,
      validationFeedback:
        "Review the entire image and OCR transcription again and include every readable printed label and value."
    };
  }

  const isComplete = review.complete;

  return {
    documentType: validatedData.documentType,
    fields: validatedData.fields,
    isComplete,
    validationFeedback: isComplete
      ? ""
      : review.feedback.trim() ||
        "Recheck the full image and OCR transcription for missing or incorrect fields."
  };
};

const routeAfterValidation = (state) => {
  if (state.isComplete) {
    return END;
  }

  if (state.extractionAttempts >= MAX_EXTRACTION_ATTEMPTS) {
    console.warn(
      `Completeness review still found issues after ${MAX_EXTRACTION_ATTEMPTS} extraction attempts; returning the best result`
    );
    return END;
  }

  return "extract";
};

const workflow = new StateGraph(state)
  .addNode("ocr", ocrNode)
  .addNode("extract", extractNode)
  .addNode("validate", validateNode)

  .addEdge(START, "ocr")
  .addEdge("ocr", "extract")
  .addEdge("extract", "validate")
  .addConditionalEdges("validate", routeAfterValidation, ["extract", END]);

const app = workflow.compile();

export const processDocument = async (file) => {
  const result = await app.invoke({
    image: file.buffer,
    rawText: "",
    documentType: "",
    fields: [],
    extractionAttempts: 0,
    validationFeedback: "",
    isComplete: false
  });

  return {
    documentType: result.documentType,
    fields: result.fields
  };
};