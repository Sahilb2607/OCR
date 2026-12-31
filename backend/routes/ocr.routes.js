import express from "express";

import upload from "../middleware/multer.middleware.js";

import {
  uploadDocument,
  getOCRHistory,
  getOCRHistoryById,
  getOCRImage
} from "../controllers/ocr.controllers.js";

const router = express.Router();

router.post(
  "/upload",
  upload.single("document"),
  uploadDocument
);

router.get(
  "/history",
  getOCRHistory
);

router.get(
  "/history/:id/image",
  getOCRImage
);

router.get(
  "/history/:id",
  getOCRHistoryById
);

export default router;