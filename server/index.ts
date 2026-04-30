import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleChat } from "./chat.js";
import type { ChatRequest } from "../src/types.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/chat", async (req, res) => {
  try {
    const body = req.body as ChatRequest;
    if (!body || !body.levelId || !body.npcId || typeof body.message !== "string") {
      res.status(400).json({ error: "missing required fields" });
      return;
    }
    const result = await handleChat(body);
    res.json(result);
  } catch (err) {
    console.error("[/api/chat]", err);
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

const PORT = Number(process.env.PORT) || 3001;

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn(
    "\n⚠️  ANTHROPIC_API_KEY is not set. The /api/chat endpoint will fail until you create a .env file (copy .env.example).\n",
  );
}

app.listen(PORT, () => {
  console.log(`server: listening on http://localhost:${PORT}`);
});
