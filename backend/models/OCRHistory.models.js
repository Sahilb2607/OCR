import mongoose from "mongoose";

const fieldSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true
    },

    value: {
      type: String,
      default: null
    }
  },
  {
    _id: false
  }
);

const ocrHistorySchema = new mongoose.Schema(
  {
    documentType: {
      type: String,
      default: "unknown"
    },

    fields: {
      type: [fieldSchema],
      default: []
    },

    image: {
      data: {
        type: Buffer,
        required: true,
        select: false
      },

      contentType: {
        type: String,
        required: true
      }
    },

    status: {
      type: String,
      enum: ["processing", "complete", "failed"],
      default: "processing",
      required: true
    }
  },
  {
    timestamps: true
  }
);

const OCRHistory = mongoose.model(
  "OCRHistory",
  ocrHistorySchema
);

export default OCRHistory;