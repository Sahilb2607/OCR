import mongoose from "mongoose";
import OCRHistory from "../models/OCRHistory.models.js";

// ======================================
// CONFIGURATION
// ======================================

const ALLOWED_OPERATIONS = ["find", "count", "stats", "update", "delete"];

const ALLOWED_FIELDS = [
  "_id",
  "status",
  "documentType",
  "createdAt",
  "updatedAt",
  "fields.key",
  "fields.value",
];

const ALLOWED_OPERATORS = ["eq", "ne", "contains", "gt", "gte", "lt", "lte"];

const ALLOWED_STATUSES = ["processing", "complete", "failed"];

const MAX_LIMIT = 50;
const MAX_MUTATION_RECORDS = 1000;

// ======================================
// VALIDATION
// ======================================

function validateOperation(operation) {
  if (!ALLOWED_OPERATIONS.includes(operation)) {
    throw new Error(`Unsupported operation: ${operation}`);
  }
}

function validateConditions(conditions = []) {
  if (!Array.isArray(conditions)) {
    throw new Error("Conditions must be an array");
  }

  if (conditions.length > 10) {
    throw new Error("Maximum 10 conditions are allowed");
  }

  for (const condition of conditions) {
    if (!ALLOWED_FIELDS.includes(condition.field)) {
      throw new Error(`Unsupported filter field: ${condition.field}`);
    }

    if (!ALLOWED_OPERATORS.includes(condition.operator)) {
      throw new Error(`Unsupported operator: ${condition.operator}`);
    }

    if (condition.value === undefined || condition.value === null) {
      throw new Error("Filter value is required");
    }

    if (
      condition.field === "status" &&
      condition.operator === "eq" &&
      !ALLOWED_STATUSES.includes(condition.value)
    ) {
      throw new Error("Invalid document status");
    }

    if (
      condition.field === "_id" &&
      !mongoose.Types.ObjectId.isValid(condition.value)
    ) {
      throw new Error("Invalid MongoDB document ID");
    }
  }
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function convertValue(field, value) {
  if (field === "_id") {
    return new mongoose.Types.ObjectId(value);
  }

  if (field === "createdAt" || field === "updatedAt") {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid date: ${value}`);
    }

    return date;
  }

  return value;
}

// ======================================
// BUILD MONGOOSE FILTER
// ======================================

function buildMongoFilter(conditions = []) {
  validateConditions(conditions);

  const filters = [];

  for (const condition of conditions) {
    const { field, operator } = condition;

    const value = convertValue(field, condition.value);

    let expression;

    switch (operator) {
      case "eq":
        expression = value;
        break;

      case "ne":
        expression = { $ne: value };
        break;

      case "contains":
        expression = {
          $regex: escapeRegex(value),
          $options: "i",
        };
        break;

      case "gt":
        expression = { $gt: value };
        break;

      case "gte":
        expression = { $gte: value };
        break;

      case "lt":
        expression = { $lt: value };
        break;

      case "lte":
        expression = { $lte: value };
        break;

      default:
        throw new Error("Invalid filter operator");
    }

    if (field === "fields.key" || field === "fields.value") {
      filters.push({
        fields: {
          $elemMatch: {
            [field.split(".")[1]]: expression,
          },
        },
      });
    } else {
      filters.push({
        [field]: expression,
      });
    }
  }

  if (filters.length === 0) {
    return {};
  }

  return filters.length === 1 ? filters[0] : { $and: filters };
}

// ======================================
// FORMAT DOCUMENTS
// ======================================

function formatDocument(document) {
  return {
    id: String(document._id),
    documentType: document.documentType,
    status: document.status,

    fields: (document.fields || []).map((field) => ({
      key: field.key,
      value: field.value,
    })),

    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

// ======================================
// FIND DOCUMENTS
// ======================================

async function findDocuments(args) {
  const {
    conditions = [],
    page = 1,
    limit = 10,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = args;

  const allowedSortFields = [
    "createdAt",
    "updatedAt",
    "documentType",
    "status",
  ];

  if (!allowedSortFields.includes(sortBy)) {
    throw new Error("Invalid sort field");
  }

  if (!["asc", "desc"].includes(sortOrder)) {
    throw new Error("Invalid sort order");
  }

  const safePage = Math.max(1, Number(page) || 1);

  const safeLimit = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || 10));

  const filter = buildMongoFilter(conditions);

  const [documents, total] = await Promise.all([
    OCRHistory.find(filter)
      .sort({
        [sortBy]: sortOrder === "asc" ? 1 : -1,
      })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),

    OCRHistory.countDocuments(filter),
  ]);

  return {
    success: true,
    operation: "find",
    documents: documents.map(formatDocument),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
      hasNextPage: safePage * safeLimit < total,
      hasPreviousPage: safePage > 1,
    },
  };
}

// ======================================
// COUNT DOCUMENTS
// ======================================

async function countDocuments(args) {
  const filter = buildMongoFilter(args.conditions || []);

  const count = await OCRHistory.countDocuments(filter);

  return {
    success: true,
    operation: "count",
    count,
  };
}

// ======================================
// DOCUMENT STATISTICS
// ======================================

async function getStatistics(args) {
  const filter = buildMongoFilter(args.conditions || []);

  const [total, statusStats, typeStats] = await Promise.all([
    OCRHistory.countDocuments(filter),

    OCRHistory.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]),

    OCRHistory.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$documentType",
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  return {
    success: true,
    operation: "stats",
    total,
    byStatus: statusStats.map((item) => ({
      status: item._id,
      count: item.count,
    })),
    byDocumentType: typeStats.map((item) => ({
      documentType: item._id,
      count: item.count,
    })),
  };
}

// ======================================
// VALIDATE UPDATES
// ======================================

function validateUpdates(updates) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error("At least one update is required");
  }

  for (const update of updates) {
    if (!["status", "documentType", "fields.value"].includes(update.field)) {
      throw new Error(`Unsupported update field: ${update.field}`);
    }

    if (update.value === undefined || update.value === null) {
      throw new Error("Update value cannot be empty");
    }

    if (update.field === "status" && !ALLOWED_STATUSES.includes(update.value)) {
      throw new Error("Invalid status value");
    }

    if (update.field === "fields.value" && !update.fieldKey) {
      throw new Error("fieldKey is required when updating extracted fields");
    }
  }
}

// ======================================
// UPDATE PREVIEW
// ======================================

async function previewUpdate(args) {
  const filter = buildMongoFilter(args.conditions || []);

  validateUpdates(args.updates);

  const documents = await OCRHistory.find(filter)
    .sort({ createdAt: -1 })
    .limit(MAX_MUTATION_RECORDS)
    .lean();

  if (documents.length === 0) {
    return {
      success: true,
      operation: "update",
      confirmationRequired: false,
      message: "No matching documents were found.",
      matchedCount: 0,
      previewIds: [],
      preview: [],
    };
  }

  if (documents.length === MAX_MUTATION_RECORDS) {
    throw new Error(
      "Mutation matches the maximum record limit. Narrow your filters.",
    );
  }

  const preview = [];

  for (const document of documents) {
    const changes = [];

    for (const update of args.updates) {
      if (update.field === "fields.value") {
        const matchingFields = (document.fields || []).filter(
          (field) => field.key === update.fieldKey,
        );

        for (const field of matchingFields) {
          changes.push({
            field: "fields.value",
            fieldKey: update.fieldKey,
            oldValue: field.value,
            newValue: update.value,
          });
        }
      } else {
        changes.push({
          field: update.field,
          oldValue: document[update.field],
          newValue: update.value,
        });
      }
    }

    preview.push({
      id: String(document._id),
      documentType: document.documentType,
      changes,
    });
  }

  return {
    success: true,
    operation: "update",
    confirmationRequired: true,
    matchedCount: documents.length,
    previewIds: documents.map((doc) => String(doc._id)),
    preview,
  };
}

// ======================================
// DELETE PREVIEW
// ======================================

async function previewDelete(args) {
  const filter = buildMongoFilter(args.conditions || []);

  if (Object.keys(filter).length === 0) {
    throw new Error("Delete requires at least one filter condition");
  }

  const documents = await OCRHistory.find(filter)
    .select("_id documentType status")
    .sort({ createdAt: -1 })
    .limit(MAX_MUTATION_RECORDS)
    .lean();

  if (documents.length === 0) {
    return {
      success: true,
      operation: "delete",
      confirmationRequired: false,
      message: "No matching documents were found.",
      matchedCount: 0,
      previewIds: [],
      preview: [],
    };
  }

  if (documents.length === MAX_MUTATION_RECORDS) {
    throw new Error("Too many records matched. Narrow your deletion filter.");
  }

  return {
    success: true,
    operation: "delete",
    confirmationRequired: true,
    matchedCount: documents.length,
    previewIds: documents.map((doc) => String(doc._id)),
    preview: documents.map((doc) => ({
      id: String(doc._id),
      documentType: doc.documentType,
      status: doc.status,
    })),
  };
}

// ======================================
// EXECUTE CONFIRMED DELETE
// ======================================

async function executeDelete(args) {
  if (args.confirmed !== true) {
    throw new Error("Deletion requires confirmation");
  }

  const ids = args.previewIds || [];

  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length >= MAX_MUTATION_RECORDS
  ) {
    throw new Error("Invalid deletion preview IDs");
  }

  if (!ids.every((id) => mongoose.Types.ObjectId.isValid(id))) {
    throw new Error("Invalid preview ID");
  }

  const filter = buildMongoFilter(args.conditions || []);

  const result = await OCRHistory.deleteMany({
    $and: [
      filter,
      {
        _id: {
          $in: ids.map((id) => new mongoose.Types.ObjectId(id)),
        },
      },
    ],
  });

  return {
    success: true,
    operation: "delete",
    deletedCount: result.deletedCount,
    message:
      result.deletedCount > 0
        ? "Documents deleted successfully."
        : "No documents were deleted.",
  };
}

// ======================================
// EXECUTE CONFIRMED UPDATE
// ======================================

async function executeUpdate(args) {
  if (args.confirmed !== true) {
    throw new Error("Update requires confirmation");
  }

  validateUpdates(args.updates);

  const ids = args.previewIds || [];

  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length >= MAX_MUTATION_RECORDS
  ) {
    throw new Error("Invalid update preview IDs");
  }

  if (!ids.every((id) => mongoose.Types.ObjectId.isValid(id))) {
    throw new Error("Invalid preview ID");
  }

  const filter = buildMongoFilter(args.conditions || []);

  const documents = await OCRHistory.find({
    $and: [
      filter,
      {
        _id: {
          $in: ids.map((id) => new mongoose.Types.ObjectId(id)),
        },
      },
    ],
  });

  const operations = [];

  for (const document of documents) {
    for (const update of args.updates) {
      if (update.field === "fields.value") {
        const fieldExists = document.fields.some(
          (field) => field.key === update.fieldKey,
        );

        if (!fieldExists) continue;

        operations.push({
          updateOne: {
            filter: {
              _id: document._id,
              fields: {
                $elemMatch: {
                  key: update.fieldKey,
                },
              },
            },
            update: {
              $set: {
                "fields.$[item].value": String(update.value),
              },
            },
            arrayFilters: [
              {
                "item.key": update.fieldKey,
              },
            ],
          },
        });
      } else {
        operations.push({
          updateOne: {
            filter: {
              _id: document._id,
            },
            update: {
              $set: {
                [update.field]: update.value,
              },
            },
          },
        });
      }
    }
  }

  if (operations.length === 0) {
    return {
      success: true,
      operation: "update",
      matchedCount: 0,
      modifiedCount: 0,
      verifiedCount: 0,
      message: "No matching fields were available to update.",
    };
  }

  const bulkResult = await OCRHistory.bulkWrite(operations, { ordered: true });

  // Verify the actual database values.
  const updatedDocuments = await OCRHistory.find({
    _id: {
      $in: ids.map((id) => new mongoose.Types.ObjectId(id)),
    },
  }).lean();

  const verificationResults = updatedDocuments.map((document) => {
    const changes = args.updates.map((update) => {
      let actualValue;

      if (update.field === "fields.value") {
        const field = document.fields.find(
          (item) => item.key === update.fieldKey,
        );

        actualValue = field?.value ?? null;
      } else {
        actualValue = document[update.field];
      }

      return {
        field: update.field,
        expected: update.value,
        actual: actualValue,
        verified: String(actualValue) === String(update.value),
      };
    });

    return {
      id: String(document._id),
      verified: changes.every((item) => item.verified),
      changes,
    };
  });

  const verifiedCount = verificationResults.filter(
    (item) => item.verified,
  ).length;

  return {
    success: verifiedCount === verificationResults.length,
    operation: "update",
    matchedCount: documents.length,
    modifiedCount: bulkResult.modifiedCount,
    verifiedCount,
    verificationResults,
    message:
      verifiedCount === verificationResults.length
        ? "Update completed and verified."
        : "Update completed but some values could not be verified.",
  };
}

// ======================================
// MAIN DATABASE TOOL
// ======================================

export async function manageDocuments(args = {}) {
  try {
    const operation = String(args.operation || "").toLowerCase();

    validateOperation(operation);

    switch (operation) {
      case "find":
        return await findDocuments(args);

      case "count":
        return await countDocuments(args);

      case "stats":
        return await getStatistics(args);

      case "update":
        if (!Array.isArray(args.conditions) || args.conditions.length === 0) {
          throw new Error("Update requires at least one filter condition");
        }

        if (args.confirmed === true) {
          return await executeUpdate(args);
        }

        return await previewUpdate(args);

      case "delete":
        if (args.confirmed === true) {
          return await executeDelete(args);
        }

        return await previewDelete(args);

      default:
        throw new Error("Unsupported operation");
    }
  } catch (error) {
    console.error("[manageDocuments] Error:", error);

    return {
      success: false,
      operation: args.operation || "unknown",
      error: error.message,
    };
  }
}
