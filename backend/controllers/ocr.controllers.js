import { fileTypeFromBuffer } from "file-type";

import OCRHistory from "../models/OCRHistory.models.js";

import {
  processDocument
} from "../services/ocr.services.js";
export const uploadDocument = async (req, res) => {
  let history;

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a document image"
      });
    }

    const fileType = await fileTypeFromBuffer(req.file.buffer);

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!fileType || !allowedTypes.includes(fileType.mime)) {
      return res.status(400).json({
        success: false,
        message: "Invalid image file"
      });
    }

    history = await OCRHistory.create({
      documentType: "unknown",
      fields: [],
      status: "processing",

      image: {
        data: req.file.buffer,
        contentType: fileType.mime
      }
    });

    const result = await processDocument(req.file);

    history.documentType = result.documentType;
    history.fields = result.fields;
    history.status = "complete";

    await history.save();

    return res.status(200).json({
      success: true,
      message: "Document processed successfully",

      data: {
        historyId: history._id,
        documentType: history.documentType,
        fields: history.fields,
        status: history.status,
        createdAt: history.createdAt
      }
    });

  } catch (error) {
    console.error("OCR Error:", error);

    if (history) {
      try {
        history.status = "failed";
        await history.save();
      } catch (updateError) {
        console.error("Status update failed:", updateError);
      }
    }

    return res.status(500).json({
      success: false,
      message: "Document processing failed",

      data: history
        ? {
            historyId: history._id,
            status: "failed"
          }
        : null
    });
  }
};

export const getOCRHistory = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);

    const limit = Math.min(
      50,
      Math.max(1, Number(req.query.limit) || 10)
    );

    const skip = (page - 1) * limit;

    const [history, total] = await Promise.all([
      OCRHistory.find()
        .select("documentType fields status createdAt updatedAt image.contentType")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      OCRHistory.countDocuments()
    ]);

    const records = history.map((item) => ({
      ...item,
      imageUrl: `/api/ocr/history/${item._id}/image`
    }));

    return res.status(200).json({
      success: true,
      data: records,

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    console.error("History Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch OCR history"
    });
  }
};

export const getOCRHistoryById = async (req, res) => {
  try {
    const history = await OCRHistory.findById(req.params.id)
      .select("-image.data")
      .lean();

    if (!history) {
      return res.status(404).json({
        success: false,
        message: "OCR history not found"
      });
    }

    return res.status(200).json({
      success: true,

      data: {
        ...history,
        imageUrl: `/api/ocr/history/${history._id}/image`
      }
    });

  } catch (error) {
    if (error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: "Invalid history ID"
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to fetch OCR history"
    });
  }
};
export const getOCRImage = async (req, res) => {
  try {
    const history = await OCRHistory.findById(req.params.id)
      .select("+image.data image.contentType");

    if (!history || !history.image?.data) {
      return res.status(404).json({
        success: false,
        message: "Image not found"
      });
    }

    res.set("Content-Type", history.image.contentType);
    res.set("Cache-Control", "private, no-store");

    return res.send(history.image.data);

  } catch (error) {
    if (error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: "Invalid history ID"
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve image"
    });
  }
};