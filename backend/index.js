import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import multer from "multer";
import livekitRoutes from "./routes/livekit.routes.js";
import connectDB from "./config/connectDB.js";

import ocrRoutes from "./routes/ocr.routes.js";

const app = express();

dotenv.config();
app.use(
  cors({
    origin: "http://localhost:5173",
  }),
);

app.use(express.json());

app.use("/api/ocr", ocrRoutes);
app.use("/api/livekit", livekitRoutes);
app.use((error, req, res, next) => {
  console.error(error);

  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  return res.status(400).json({
    success: false,
    message: error.message || "Something went wrong",
  });
});

const PORT = process.env.PORT;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

startServer();
