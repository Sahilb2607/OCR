import { Ollama } from "ollama";
import dotenv from "dotenv";

dotenv.config();
export const visionModel = process.env.VISION_MODEL;
export const textModel = process.env.TEXT_MODEL;

const ollamaHost = (
  process.env.OLLAMA_HOST
)

export const llm = new Ollama({
  host: ollamaHost,
});