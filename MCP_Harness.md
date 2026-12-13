# MCP Harness — Plan: Generalize the LLM Provider

A design doc for removing this app's hard dependency on Anthropic's SDK and turning the LLM call into a pluggable interface the user owns. The app becomes a **harness** that ships scenes, prompts, state, and mock mode; users bring their own model provider (Anthropic, OpenAI, Google, Azure, local Ollama, an MCP server, …) and their own API key. Liability, cost, moderation, and data-handling obligations shift to the user.

---

## Current state (the coupling we want to remove)

The LLM call is a single server-side chokepoint:

- `server/chat.ts:1` — imports `Anthropic` from `@anthropic-ai/sdk`, instantiates `const client = new Anthropic()` at module load.
- `server/chat.ts:42` — calls `client.messages.create({ model: "claude-opus-4-7", ... })` with Anthropic-specific shape: `system: [{ type: "text", text, cache_control: { type: "ephemeral" } }]`, `output_config.format.type: "json_schema"`.
- `server/index.ts:140` — warns if `ANTHROPIC_API_KEY` is not set; `/api/chat` is where the LLM call happens.
- `package.json:15` — `@anthropic-ai/sdk` is a runtime dependency.
- `.env.example:1` — `ANTHROPIC_API_KEY` is treated as required infra config.

Everything else is provider-agnostic already:

- `server/personas.ts` builds a plain-text system prompt from the scene graph.
- `server/chat.ts buildSchema()` produces a plain JSON Schema.
- `server/mocks.ts` already demonstrates the adapter pattern (same input, same output, no LLM).
- `src/types.ts` defines `ChatRequest` → `NPCActionResponse` as the only contract the engine cares about.

So the surgery is small: everything *around* the LLM call is reusable; only the call site and the key management need to move.

---

## How this changes the way users interact with the product

Today, the operator (whoever deploys the Render/Docker instance) pays for every player's tokens, and Anthropic is the only option. After the change:

1. **First-run provider setup.** On first launch (or via a new "Settings → AI Provider" screen), the user picks a provider from a list (Anthropic, OpenAI, Google Gemini, Azure OpenAI, Ollama/local, "MCP server", "None (mock-only)"). They paste their API key and pick a model.
2. **Key lives on the user's device.** Keys are stored in `localStorage` (browser) with a clear "your key, your device, your bill" disclosure. The hosted app never sees the key. For self-hosters who prefer server-side keys, the adapter still supports an env-var mode (same code path, different source of config).
3. **Mock mode remains the default** and the zero-config path. A new user with no key configured can still play every seed scene end-to-end — they're pinned to mock mode, and the "🤖 LLM mode" toggle is disabled with a tooltip pointing to Settings.
4. **Liability disclosure at setup.** Before saving a key, the user accepts a short notice: "Your provider, your key, your bill. You are responsible for your provider's terms of use, acceptable-use policies, moderation, and data retention. This app sends scene prompts and player messages directly from your browser to the provider you selected." Acceptance is recorded in localStorage so we don't nag on every launch.
5. **Export changes slightly.** The export already records `used_mock_mode` / `used_real_llm`; it will also record `provider` + `model` so a teacher can tell "this run was Claude Opus 4.7" vs "this run was GPT-4o" vs "this run was Llama-3.1 70B via Ollama".
6. **Teachers can share scenes without sharing keys.** Scenes in Supabase remain provider-agnostic — nothing in a scene JSON references Anthropic. A teacher exports a scene to a colleague; the colleague loads it with their own provider configured.
7. **Classroom deploys get simpler.** A school running the app on an internal network can plug in a local Ollama endpoint, keep all traffic on-prem, and never need to procure a commercial API contract.

**What does NOT change for users**: the game loop, the editor, the scene schema, mock mode, the export format's conversational content, the chat UX. The only new surface area is a Settings screen.

---

## How the change works (architecture)

### 1. The adapter interface

A single TypeScript interface describes what the engine needs. Every provider — including mock — implements it.

```ts
// src/providers/types.ts
export interface NPCTurnRequest {
  systemPrompt: string;          // built by personas.ts (provider-agnostic)
  messages: ProviderMessage[];   // normalized role/content pairs
  schema: JSONSchema;            // the NPCActionResponse schema
  cacheHint?: {                  // optional — providers that support it use it
    systemPromptStable: boolean;
  };
  maxTokens: number;
  temperature?: number;
}

export interface ProviderMessage {
  role: "user" | "assistant";
  content: string;               // text-only for now; attachments land here later
}

export interface LLMProvider {
  id: string;                    // "anthropic" | "openai" | "ollama" | "mock" | "mcp" | ...
  displayName: string;
  models(): Promise<ModelInfo[]> | ModelInfo[];
  createNPCTurn(req: NPCTurnRequest, config: ProviderConfig): Promise<NPCActionResponse>;
}

export interface ProviderConfig {
  apiKey?: string;
  baseUrl?: string;              // for self-hosted / proxy / Ollama
  model: string;
  extra?: Record<string, string>;
}
```

The adapter is responsible for:
- Translating `systemPrompt` + `messages` + `schema` into the provider's native request shape.
- Using the provider's structured-output / JSON-mode / tool-call feature to enforce the schema. If the provider has no structured-output primitive, the adapter does its own JSON-parse-and-coerce with the same guards `server/chat.ts` already has.
- Normalizing the response back into `NPCActionResponse` (the existing contract — no engine changes).
- Honoring `cacheHint.systemPromptStable` using whatever caching primitive the provider offers (Anthropic `cache_control: ephemeral`, OpenAI prompt caching, Google context caching, nothing for Ollama).

The existing mock matcher (`server/mocks.ts buildMockResponse`) becomes the first adapter: `MockProvider` wraps it, with no API key, no network, same contract.

### 2. Where does the call happen? (client vs server)

The core question. Three options:

| Where | Pros | Cons |
|---|---|---|
| **Client-side** (browser → provider) | True liability shift — hosted app never touches the key. No server API cost. Works in static-hosting mode. | CORS: not all providers allow browser calls (OpenAI does via `dangerouslyAllowBrowser`; Anthropic requires a header; some don't allow at all). Key sits in localStorage. |
| **Server-side BYOK** (user key → server → provider) | No CORS issues. Works with any provider. | Operator *technically* proxies the request, so liability is murkier. Operator sees the key in-flight. |
| **User-run proxy / MCP server** | Cleanest liability — user runs their own endpoint, app just hits it. | Users must run infrastructure. Realistic only for schools / power users. |

**Recommended split: client-side by default, server-side as a fallback for providers that forbid browser calls.** The adapter interface is identical either way — only the transport changes. The Settings UI picks the right transport per provider:

- Anthropic: client-side (with `anthropic-dangerous-direct-browser-access: true`) or server-side proxy.
- OpenAI: client-side (`dangerouslyAllowBrowser: true`).
- Google Gemini: client-side via `@google/generative-ai`.
- Azure OpenAI: client-side.
- Ollama: client-side (user's own `localhost:11434`).
- MCP: client-side WebSocket/HTTP to the user's MCP server.
- Mock: no network.

The server degenerates. `/api/chat` either (a) goes away entirely once all supported providers work client-side, or (b) stays as a thin passthrough for the "server-side BYOK" option: receives `{ provider, config, request }`, hands off to the server-side adapter registry, returns the response. **Either way, the server stops embedding any provider SDK at the module-load level.** No more `new Anthropic()` at startup.

### 3. Prompt caching across providers

`server/chat.ts:49` hardcodes Anthropic's cache marker. The adapter abstracts it. The engine just says "this part is stable across turns"; each adapter decides how to express that:

- **Anthropic**: splits system into text blocks with `cache_control: ephemeral`.
- **OpenAI**: relies on automatic prompt-prefix caching (no explicit marker needed; just keep the prefix stable, which we already do).
- **Google**: optional explicit `cachedContent` resource for >32K prefixes; otherwise nothing.
- **Ollama / local**: no-op.

### 4. Model selection

Today `"claude-opus-4-7"` is a string literal in `server/chat.ts:43`. It moves into `ProviderConfig.model`, sourced from the user's settings, defaulted per provider (Anthropic → opus-4-7, OpenAI → gpt-4o, Ollama → llama3.1:70b).

### 5. Schema robustness

Not all providers enforce JSON Schema the way Anthropic's structured outputs do. The adapter contract says "return a valid `NPCActionResponse` or throw". Each adapter should:

1. Prefer the provider's native structured-output / tool-call feature (OpenAI `response_format: json_schema`, Google `responseSchema`, Anthropic structured outputs).
2. Fall back to "ask for JSON in the prompt + parse + re-prompt on parse failure" for providers without the primitive (Ollama models without strict JSON mode).
3. After parse, run the existing clamp/coerce logic from `server/chat.ts:75-88` — that logic is sound and provider-agnostic; promote it to a shared helper.

### 6. MCP as a specific adapter (not the whole story)

Since the file is called *MCP Harness*: MCP (Model Context Protocol) fits naturally as **one specific adapter**. An `MCPProvider` would take an MCP server URL + tool name (e.g. `npc.turn`) and let a user run inference inside their own MCP server stack. This is attractive for schools / enterprises that already have MCP infrastructure for governance. We don't *reshape the whole app around MCP* — we just make MCP one of the plug-in options. The broader interface above is what actually generalizes the dependency; MCP is the strongest liability-shifting instance of it.

---

## High-level implementation steps

Phased so each step is independently shippable and the mock-mode path never regresses.

### Phase 1 — Extract the interface (no behavior change)

1. Add `src/providers/types.ts` with `LLMProvider`, `ProviderConfig`, `NPCTurnRequest`, `ModelInfo`.
2. Create `src/providers/anthropic.ts` and move the current `server/chat.ts` LLM call body into `AnthropicProvider.createNPCTurn`. Keep it on the server for now; just restructure.
3. Create `src/providers/mock.ts` wrapping the existing `buildMockResponse`. Both the server (temporarily) and the client will share this module.
4. Create `src/providers/registry.ts` — a small map `id → LLMProvider` with runtime registration.
5. Refactor `server/chat.ts:handleChat` to look up the provider by id and call `createNPCTurn`. Default id stays `"anthropic"` and config comes from env vars — **identical behavior to today**.
6. Extract the response-coercion block (`server/chat.ts:75-88`) into `src/providers/coerce.ts` so every adapter uses the same clamping.

### Phase 2 — Move the call to the client

7. Add a `src/settings/Settings.tsx` screen reachable from `StartScreen`. Fields: provider dropdown, API key, base URL (optional), model.
8. Store settings in `localStorage` under a versioned key (`eduai.provider.v1`). Add a liability-acceptance checkbox and timestamp.
9. Replace `src/api/chat.ts postChat()` with a new call site that:
    - Reads provider settings from localStorage.
    - Looks up the adapter in the client-side registry.
    - Calls `adapter.createNPCTurn(...)` directly from the browser.
    - Falls back to POSTing to `/api/chat` **only** when the selected provider is marked `requiresServerProxy: true`.
10. Server-side `/api/chat` becomes the proxy fallback: accepts `{ providerId, config, request }`, uses the server-side registry, returns the response. Keep it behind the same endpoint for continuity; mark it deprecated in a comment.
11. Have the client call `buildSystemPrompt` + `buildMessages` + `buildSchema` from shared modules. These are already pure functions — move them from `server/` to `src/providers/prompt-build.ts` so both sides can import.

### Phase 3 — Add real providers

12. `src/providers/openai.ts` — uses `openai` SDK with `dangerouslyAllowBrowser: true`, `response_format: { type: "json_schema", json_schema: { ... } }`.
13. `src/providers/google.ts` — uses `@google/generative-ai` with `responseSchema`.
14. `src/providers/ollama.ts` — vanilla `fetch` to `baseUrl/api/chat` with `format: "json"`; does its own schema validation via the coerce helper; no caching.
15. (Optional) `src/providers/azure.ts` — same shape as OpenAI with Azure endpoint config.
16. (Optional) `src/providers/mcp.ts` — connects to a user-configured MCP server, calls a `npc.turn` tool.
17. Each adapter ships with a `modelPresets` list the Settings UI reads for the model dropdown.

### Phase 4 — Harden the UX

18. **Mock mode is the only default.** On first launch, no provider is configured → the "🤖 LLM mode" toolbar button is disabled with tooltip "Configure an AI provider in Settings to enable this".
19. The chat banner gains a third style for "LLM mode via `{provider}`" so it's always obvious which brain is talking. Record `provider` + `model` on each `npc_reply` event in `state.events` (similar to how `mock` is recorded today).
20. Export writes a `providers_used: [{provider, model, turns}]` block to the JSON export and a one-line "Powered by: Claude Opus 4.7 (12 turns), GPT-4o (3 turns), Mock (5 turns)" to the Markdown header.
21. Settings screen has a "Test connection" button that fires a single `createNPCTurn` with a trivial scene and reports latency + success.
22. Clear error surfaces for provider failures: quota exceeded, invalid key, CORS blocked, schema violation after N retries. Each maps to a recognizable toast + a doc link.

### Phase 5 — Decouple infra

23. Remove `@anthropic-ai/sdk` from the top of `package.json dependencies`; move it to an optional peer / lazy-loaded dynamic import so the base install has no provider SDK at all. Each provider adapter dynamic-imports its SDK on first use.
24. Drop `ANTHROPIC_API_KEY` from `.env.example` and the startup warning in `server/index.ts:140`. Add a `README` section explaining the BYO-provider model.
25. Update the Docker image to not need any provider env vars.
26. Update `CLAUDE.md`: delete the "Required env vars" ANTHROPIC line, swap the Stack/Backend paragraph to describe the harness model.
27. Update the scene-builder skill (`.claude/skills/scene-builder/SKILL.md`) to note that scenes stay provider-agnostic — nothing the author writes should reference a provider.

### Phase 6 — Optional follow-ups

28. Encrypt the stored API key with a passphrase (WebCrypto `AES-GCM`) so a shared classroom computer doesn't leak keys between accounts.
29. Add a "provider usage estimate" UI that counts tokens per turn and displays running cost per provider's published price.
30. Add a per-scene "recommended provider/model" hint (purely advisory; author's suggestion, user can override).

---

## Risks / open questions

- **CORS and browser-direct provider calls.** Anthropic requires an explicit opt-in header and historically discouraged direct browser calls; providers' positions change. For any provider that blocks browser calls outright, we fall back to the server-proxy mode — which weakens the liability story. Worth documenting per-provider status in the Settings screen.
- **Key in localStorage is not strong security.** XSS on our own site would leak keys. Mitigation: strict CSP, no inline scripts beyond Vite's, optionally the WebCrypto passphrase encryption from Phase 6. Classrooms with shared devices are the main risk.
- **Schema fidelity varies.** Anthropic's structured outputs enforce enums strictly; OpenAI's JSON mode does too (with `strict: true`); Google's is good; Ollama JSON mode is best-effort. Adapters for weaker providers need the retry/coerce loop or we accept occasional invalid concept ids (the engine already filters unknowns).
- **Caching parity.** Losing Anthropic's explicit cache marker on other providers means cold-start latency on every turn for those providers. Not a correctness issue, just cost/latency. Document it.
- **Deprecation plan for the server-side Anthropic path.** Keep it one release for migration, then remove. Existing deploys with only `ANTHROPIC_API_KEY` set keep working through Phase 2, break in Phase 5.
- **Mock-mode as the floor.** Everything above assumes mock stays first-class. The project already treats it this way (`GameEngine.initialState` sets `mock_mode_active: true`), so Phase 4 step 18 is a small tightening, not a philosophical change.

---

## What success looks like

- `grep -r "@anthropic-ai/sdk" server/ src/` returns only `src/providers/anthropic.ts`.
- `.env.example` has no provider key.
- A new user can clone the repo, `npm install`, `npm run dev`, click into any seed scene, and play — zero configuration, mock mode.
- A user who wants real LLM replies configures a provider in Settings, accepts the liability notice, and the game calls their provider directly from the browser.
- The server has zero provider-specific code in the default (client-direct) path; it holds only Supabase + scene CRUD + the deprecated BYOK proxy fallback.
- The scene schema, editor, mock mode, and export format are untouched.