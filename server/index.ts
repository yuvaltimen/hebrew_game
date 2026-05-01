import "dotenv/config";
import express from "express";
import cors from "cors";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { handleChat } from "./chat.js";
import {
  deleteLevel,
  getLevel,
  listLevels,
  saveLevel,
  seedIfMissing,
} from "./levels.js";
import type { ChatRequest, LevelDefinition } from "../src/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = join(__dirname, "..", "dist");

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// ---- Designer auth ----
//
// The DESIGNER_TOKEN env var is the shared secret. Curator pastes it into the
// frontend once via the "Designer access" flow; the frontend stores it in
// localStorage and sends it as `X-Designer-Token` on requests that need it.
// Students never know the token, so they can't toggle mock mode or pass the
// designer-only checks below.

function getDesignerToken(): string | null {
  const t = process.env.DESIGNER_TOKEN;
  return t && t.trim() ? t.trim() : null;
}

function isDesigner(req: express.Request): boolean {
  const expected = getDesignerToken();
  if (!expected) return false;
  const supplied = req.header("x-designer-token");
  return typeof supplied === "string" && supplied === expected;
}

app.post("/api/designer/auth", (req, res) => {
  const expected = getDesignerToken();
  if (!expected) {
    res
      .status(503)
      .json({ error: "designer mode is not configured on this server" });
    return;
  }
  const { token } = (req.body ?? {}) as { token?: string };
  if (typeof token !== "string" || token !== expected) {
    res.status(401).json({ error: "invalid token" });
    return;
  }
  res.json({ ok: true });
});

// ---- Levels ----

app.get("/api/levels", async (_req, res) => {
  try {
    const levels = await listLevels();
    // Return summary first (id/title) — full bodies on the same call to keep it simple.
    res.json({ levels });
  } catch (err) {
    console.error("[GET /api/levels]", err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

app.get("/api/levels/:id", async (req, res) => {
  try {
    const level = await getLevel(req.params.id);
    if (!level) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json(level);
  } catch (err) {
    console.error("[GET /api/levels/:id]", err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

app.put("/api/levels/:id", async (req, res) => {
  try {
    const body = req.body as LevelDefinition;
    if (!body || body.id !== req.params.id) {
      res.status(400).json({ error: "id mismatch between url and body" });
      return;
    }
    await saveLevel(body);
    res.json({ ok: true, id: body.id });
  } catch (err) {
    console.error("[PUT /api/levels/:id]", err);
    res.status(400).json({ error: errorMessage(err) });
  }
});

app.post("/api/levels", async (req, res) => {
  try {
    const body = req.body as LevelDefinition;
    if (!body || !body.id) {
      res.status(400).json({ error: "missing level body or id" });
      return;
    }
    const existing = await getLevel(body.id);
    if (existing) {
      res
        .status(409)
        .json({ error: `level "${body.id}" already exists; use PUT to update` });
      return;
    }
    await saveLevel(body);
    res.status(201).json({ ok: true, id: body.id });
  } catch (err) {
    console.error("[POST /api/levels]", err);
    res.status(400).json({ error: errorMessage(err) });
  }
});

app.delete("/api/levels/:id", async (req, res) => {
  try {
    await deleteLevel(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/levels/:id]", err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

// ---- Chat ----

app.post("/api/chat", async (req, res) => {
  try {
    const body = req.body as ChatRequest;
    if (
      !body ||
      !body.levelId ||
      !body.npcId ||
      typeof body.message !== "string"
    ) {
      res.status(400).json({ error: "missing required fields" });
      return;
    }
    // Mock mode is designer-only. Reject with 403 if the request asks for
    // mock=true without a valid designer token. Real LLM calls remain open
    // to all (students need them).
    if (body.mock && !isDesigner(req)) {
      res.status(403).json({ error: "mock mode requires designer auth" });
      return;
    }
    const result = await handleChat(body);
    res.json(result);
  } catch (err) {
    console.error("[/api/chat]", err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

// ---- Static frontend (production) ----

// In production, this same Express process serves the built React bundle so
// the whole app lives at one URL (no CORS, no separate frontend deployment).
// In dev, Vite handles this on port 5173 and proxies /api/* to us.
if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  // SPA fallback — any non-API GET returns index.html so client routing works.
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(join(DIST_DIR, "index.html"));
  });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const PORT = Number(process.env.PORT) || 3001;

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn(
    "\n⚠️  ANTHROPIC_API_KEY is not set. The /api/chat endpoint will fail until you create a .env file (copy .env.example).\n",
  );
}

(async () => {
  await seedIfMissing();
  app.listen(PORT, () => {
    console.log(`server: listening on http://localhost:${PORT}`);
  });
})();
