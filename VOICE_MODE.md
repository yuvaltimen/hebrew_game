# VOICE_MODE.md — Plan for end-to-end spoken Hebrew

A planning document for adding **voice as the primary modality** of the conversation — not "text + an STT button" and not "text + TTS playback," but actual spoken Hebrew flowing both directions, end-to-end, without a written intermediate. No implementation here, just scope and design choices.

---

## 1. Goal

Replace the text chat panel's "type a message → submit → wait for text reply" loop with a **continuous voice conversation** where the player speaks Hebrew to the NPC and the NPC speaks back, with sub-second latency.

The teacher's pedagogical goal: students practice spoken Hebrew with a patient, in-character interlocutor. Listening comprehension, accent, conversational rhythm — none of which the current text-only path exercises.

---

## 2. Why end-to-end speech-to-speech (not STT + LLM + TTS)

Stitching three separate calls together has known costs:
- **Latency** — STT (~1s) + LLM (~3–8s) + TTS (~1–2s) = 5–11s per turn. Conversation feels broken.
- **Three failure modes** — any of the three pieces can mishear, hallucinate, or mispronounce.
- **No prosody continuity** — the LLM doesn't know the player's tone; the TTS doesn't know what to emphasize.

End-to-end speech-to-speech models (audio in, audio out, single API) target ~300–500ms first-audio latency and preserve prosody, hesitation, emotional cues, and interruption handling natively. This is the right architecture for a real-time classroom feel.

---

## 3. Provider choice

Two production-ready options, both with similar shapes:

| | OpenAI Realtime API (`gpt-4o-realtime`) | Google Gemini Live API |
|---|---|---|
| Transport | WebSocket | WebSocket |
| Tool/function calls | Yes (during the audio session) | Yes |
| Hebrew quality | Reasonable, English-trained primarily | Reasonable, similar caveat |
| Per-voice variety | ~6 fixed voices | ~5 fixed voices |
| Pricing (rough) | $0.06/min in, $0.24/min out | Comparable |

**Default recommendation: OpenAI Realtime.** Slightly more mature tool calling and easier function-call wiring for the structured signals. **A 1-day spike is non-negotiable** before committing — run 5 turns of authentic Hebrew dialogue (different registers, dispositions, beginner-broken Hebrew, idiomatic Hebrew) through both providers, have a Hebrew speaker rate naturalness. This decision flips on Hebrew quality, not API ergonomics.

**Anthropic doesn't have a native realtime/voice API yet** as of this doc. Voice mode means leaving the Claude ecosystem for the voice loop. Text mode (the current path) stays on Claude.

---

## 4. Architecture

```
  Browser                    Your server                    OpenAI Realtime
  -------                    -----------                    ---------------
  mic capture  →→→  WebSocket A  →→→  WebSocket B  →→→  audio in
  (PCM16)            (proxy +              (single             (one
  audio playback     auth +                upstream             session
  ←←←  WebSocket A   per-NPC               connection           per
  audio out         session config)        per active           NPC
                                          chat)                conversation)
```

Key points:

- **Server-side proxy is required.** The OpenAI API key cannot ship to the browser. The server holds the upstream WebSocket; the client holds a downstream one to the server. The server forwards audio frames in both directions and injects the per-NPC system prompt + tool spec at session start.
- **One Realtime session per active NPC conversation.** When the player walks up to a new NPC and presses Space, the server opens a fresh upstream session with that NPC's persona injected. Closing the chat closes the session. The current scene's other NPCs do **not** stream concurrently — only the NPC the player is talking to.
- **Per-NPC system prompt is unchanged.** `server/personas.ts` is reused as-is; its output goes into the Realtime session's `instructions` field.
- **State signals come back via function calls.** The Realtime session is configured with a tool the model invokes when it recognizes or reveals a concept (see §8).
- **Text mode stays.** Voice is opt-in; the current text path through Claude is the default and the fallback.

---

## 5. What stays, what changes, what's lost

### Stays unchanged

- The scene schema (`SceneDefinition`, entities, concepts, triggers).
- `server/personas.ts` — the persona builder. Its output is reused as the Realtime session's instructions.
- The engine's pure functions (`applyNPCResponse`, trigger firing, state updates).
- The progress panel structure (Learned, Conveyed, Bookmarks).
- The export format (JSON + Markdown). Voice sessions still produce text transcripts via the Realtime API's transcription channel.
- The validator. The skill. The editor (with one addition — see §6).

### Changes

- **`server/chat.ts`** becomes a hybrid: HTTP for text mode (today), WebSocket proxy for voice mode (new).
- **`src/components/ChatPanel.tsx`** gains a voice-mode rendering: no text input, a mic button (push-to-talk OR continuous), live audio playback, optional transcript caption.
- **`src/api/chat.ts`** gets a parallel `openVoiceSession(sceneId, npcId)` returning a connection object instead of a single response.
- **State model** picks up a `voice_mode_active: boolean` flag (parallel to `mock_mode_active`). Mode is global to the session, not per-NPC.

### Lost / costs

- **Anthropic prompt caching** is gone in voice mode. The system prompt is rebuilt per Realtime session and sent verbatim. Realtime providers don't currently offer the same `cache_control: ephemeral` mechanism. Cost impact is real — our system prompt is large (entity graph + persona + concepts).
- **Mock mode is text-only.** Voice + mock would require pre-recorded audio per mock entry, which is an authoring nightmare. Voice mode toggles mock mode off; mock mode toggles voice mode off. They're mutually exclusive.
- **Determinism is gone.** Mock mode gave the curator instant repeatable testing; voice mode is always live API.
- **Some structured signals will be missed.** Function calls during streaming audio are flakier than structured JSON output. Plan for ~10–20% miss rate on concept events; mitigate with a post-turn text analysis pass (§8).
- **Cost per session jumps.** Today a long session is pennies on text-Claude; voice is ~$0.30/minute. A 10-minute session is ~$3. Plan billing accordingly.

---

## 6. Schema additions

### `NPCEntity.voice_id?: string`

Curator picks one of the provider's voices per NPC (e.g. OpenAI offers `alloy`, `echo`, `fable`, `onyx`, `nova`, `shimmer`). Falls back to a deterministic hash-of-id assignment if unset, so curators don't have to think about it. Editor adds a dropdown in the NPC form.

### `SceneDefinition.voice_default?: string`

Optional default voice for any NPC without `voice_id`. Useful when the curator wants all NPCs in a scene to share a register.

### Optional: `Concept.spoken_he?: string`

The Hebrew rendition of a concept's content as it should be **spoken** (vs. as written). Differs from `display_he` — written Hebrew is read silently; spoken Hebrew might use different word choices, contractions, or stress. Probably skip in v1; add later if Hebrew speakers report mismatch.

---

## 7. Engine + state changes

### State

- `state.voice_mode_active: boolean` — analogous to `mock_mode_active`, mutually exclusive with it.
- Each `npc_reply` event gets a `mode: "text" | "voice"` field so the export can distinguish per-turn modality (a session might switch mid-game).
- Optional: `state.audio_clips: Record<eventId, Blob | URL>` — keep audio handles for the post-session export. Costs storage; opt-in only.

### New events

- `voice_session_started` / `voice_session_ended` — bracket each voice conversation, useful for the export timeline.
- `audio_interrupted` — fired when the player starts speaking over the NPC. Realtime APIs surface this natively; it's worth recording.

### Trigger system

No changes. Triggers fire on `concept_recognized` / `concept_revealed` regardless of how the concept was marked (text structured-output vs. voice function-call).

---

## 8. Function calling for structured signals

The Realtime session is configured with **one tool** the model invokes during dialogue:

```
mark_turn(
  recognized_concepts: string[],   // enum-constrained to npc.watching_for
  revealed_concepts: string[],     // enum-constrained to npc.can_reveal
  trust_delta: int,                // -3..+3
  mood: enum
)
```

Same shape as today's structured output — just delivered via tool call mid-stream instead of as a final JSON response. The model is instructed (in the persona prompt) to call this tool **once per conversational turn**, after the audio reply but before the next player turn.

### The flakiness problem

Realtime models miss tool calls more often than non-streaming models. Some replies will pass without a `mark_turn` invocation even when a concept clearly fired. Mitigations, in priority order:

1. **System prompt reinforcement.** Append a strong reminder ("call mark_turn after every reply, even if all fields are empty/zero") to the persona block.
2. **Backup post-turn analysis.** When the audio reply ends, run the transcript through a fast text model (Haiku 4.5 with prompt caching on the persona) for a single classification call: "did the player convey concept X / Y? did the NPC reveal concept A / B?" Returns the same structured output, the engine merges it with whatever the tool call captured. Adds ~500ms post-reply latency and pennies in cost. Worth it.
3. **Validator-style warning.** If 3 player turns pass with no `mark_turn` calls, log a server-side warning. Helps catch a misconfigured session early.

### Per-NPC tool spec

Each NPC's tool definition has its own enum constraints (matching `watching_for` / `can_reveal`). Reuse `buildSchema()` from `chat.ts` — extract the relevant pieces into a shared helper.

---

## 9. UI changes

### The chat panel in voice mode

- Text input → gone. Replaced by a mic button (push-to-talk, hold spacebar OR click).
- A live waveform indicator while the player is speaking.
- The NPC portrait's existing `speaking` mouth animation hooks to **actual audio playback duration** instead of a generic loading spinner.
- Optional transcript caption below the portrait — toggle on/off, text appears as the Realtime API streams transcripts back. Good for accessibility and for hearing-impaired students.
- A subtle "press space to interrupt" hint (optional UX flourish — most students won't).

### The play screen toolbar

A new mode toggle alongside the existing `🧪 Mock mode` / `🤖 LLM mode`:

- `📝 Text mode` (default — current Claude pipeline)
- `🎙️ Voice mode` (new — Realtime API)

The toggles are mutually exclusive: switching to voice forces mock off; switching to mock forces voice off. The safety prompt for enabling LLM mode (already in place) doubles for enabling voice mode — same "this costs tokens, this is slower than mock" warning, plus a "this requires a working mic" check.

### Mode indicator inside the chat panel

The existing Hebrew-text mode banner extends to three states:
- 🧪 מצב הדגמה (mock — green)
- 📝 מצב טקסט אמיתי (text + LLM — amber)
- 🎙️ מצב קול חי (voice — purple)

### The editor

One small addition: **per-NPC voice picker** in the entity form. A dropdown with 5–6 named voices. Curator can preview each one with a 5-second sample (button next to the dropdown that hits a `/api/voice-preview` endpoint). Optional but high-value — voice variety is what makes a scene's NPCs feel like distinct people.

---

## 10. Mock mode in voice context

Mock and voice are mutually exclusive (§5). When the curator switches modes in the play toolbar, the inactive one disables. The export header captures the per-turn modality via the `mode` field on `npc_reply` events, so a session that switched mid-game shows the breakdown.

If a curator wants to test scene flow without LLM cost, they use mock mode (text-based, instant). If they want to test the voice experience, they use voice mode (real API, real cost). There's no "mock voice mode" — that's a future direction (pre-recorded audio per mock entry) but not in scope for v1.

---

## 11. Cost model

Per OpenAI Realtime pricing (rough — verify before building):
- Audio input: ~$0.06/minute
- Audio output: ~$0.24/minute
- A balanced 10-minute session: ~$3.

Cost considerations to address in implementation:
- **Per-session cost cap** — server-side fuse that closes the upstream session if cumulative audio exceeds a configurable limit (default: 15 minutes). Avoids stuck sessions racking up bills.
- **Per-day / per-class budget alerts** — Render env var `VOICE_DAILY_BUDGET_USD`, server logs and rejects new sessions when exceeded.
- **Cost per session in the export** — calculated from session-duration metadata returned by the API. Teachers see roughly what each playthrough cost.
- **Backup-pass cost** — the post-turn classifier (§8.2) is Haiku-cheap. Negligible relative to the audio.

Ballpark: a class of 30 students each playing a 10-minute voice session = ~$90 per class run-through. Probably affordable for teacher-led sessions; probably not affordable for "students play unattended at home." Plan accordingly.

---

## 12. Gotchas

These are the items most likely to surprise the team during implementation.

### Hebrew accent on L2 learners

Realtime models are English-trained primarily. Hebrew quality is acceptable for native speech but gets dicey with **heavily accented Hebrew from English-speaking learners** — exactly the population using this app. Plan time for the Hebrew-quality spike (§3) and budget for **graceful degradation** when the model misunderstands ("can you say that again?" prompted in Hebrew).

### Tool calls during streaming audio are flaky

Already discussed (§8). Backup pass is mandatory, not optional.

### WebSocket connection management

- **Reconnection on network drop** — students on flaky school WiFi will disconnect mid-conversation. Need exponential-backoff reconnect with session resume (or at minimum: a clean "reconnecting…" state and a "your previous reply may have been lost" notice).
- **Idle timeout** — the player walks away from the keyboard, the upstream session bills until manually closed. Auto-close after N seconds of silence + chat panel inactivity.
- **Concurrent session limits per API key** — OpenAI imposes per-org WebSocket caps. A class of 30 simultaneous voice sessions might exceed these. Verify limits before deploying for a real classroom; consider account-level quota.

### Mobile audio permissions

iOS Safari requires user-gesture-initiated audio playback (the mic button click qualifies). Background tab audio plays differently. Test on iPad and iPhone before assuming "browser-based = works everywhere."

### Audio echo / classroom feedback

If a teacher demos the app over a projector, NPC audio can loop into the student mic and confuse the model. Recommend **headphones for voice mode**, surfaced as a hint in the safety-prompt dialog.

### Session continuity across NPC switches

Each NPC has its own conversation history (per `state.chats[npcId]`). When the player switches NPCs (closes one chat, opens another), the Realtime session for the first NPC closes and a fresh one opens for the second. **The second NPC has no audio context from the first conversation**, but it does have the volatile-state block (npcs_met, learned_concepts) injected as the user's first message — same as today. The information-broker pattern (`can_reveal` from NPC A, `watching_for` on NPC B) still works because the player carries the info verbally between sessions.

### Privacy and student consent

Streaming **minor students' audio** through OpenAI/Google has consent implications schools care about. Required:
- Explicit consent flow before voice mode is available (one-time dialog: "this sends your voice to a third-party AI").
- A clear privacy line in the play UI when voice is active.
- Don't log raw audio server-side beyond the live session. Optionally, **don't include audio in the export** — text transcript only by default. Audio-clip storage is opt-in with retention policy.
- Document the OpenAI/Google data-handling policy in `CLAUDE.md` and the teacher onboarding.

### Per-NPC voice continuity

Same NPC across multiple sessions or scenes should sound the same. Pick voice from `npc.voice_id` deterministically; don't randomize. Consider whether voice continuity matters across **scenes** (e.g. if a future feature lets the same NPC name appear in two scenes, do they share a voice?). Probably yes; document if not.

### Interrupt / barge-in handling

Realtime APIs handle barge-in natively (player starts speaking → NPC stops). The UI needs to:
- Cancel current audio playback on interrupt.
- Fire an `audio_interrupted` event so the export reflects the moment.
- Not let the partial NPC audio be counted as a full reply (concept events tied to that turn shouldn't fire — the NPC didn't actually finish saying the thing).

### Cost surprise from infinite-stream bugs

Bug where a session never closes = bill that never stops. Defensive measures:
- Hard timeout on every Realtime session (e.g. 20 minutes max).
- Server-side count of open sessions per user; reject new ones beyond a small cap.
- Daily budget alarm.

### The Anthropic-cache loss is real

Today our system prompt for a 5-NPC scene is ~3–5KB. Anthropic prompt caching means the persona costs are amortized across turns. In voice mode the persona is sent fresh per session start. If you want per-NPC sessions to be cheap, **trim the persona aggressively for voice mode** — drop the verbose `description` fields, lean on terser instructions. Worth a separate tuning pass once voice is wired up.

### Fallback when voice is unavailable

If the API is down, mic permission is denied, browser doesn't support `MediaStream`, or budget is exceeded, the play screen falls back to text mode automatically with a clear message. Don't dead-end the student.

---

## 13. Phased rollout

### Phase 0 — Hebrew quality spike (1 day)

Hand-script 5 turns of Hebrew dialogue (mix of beginner-broken and idiomatic), run through OpenAI Realtime and Gemini Live, have a Hebrew-speaker rate naturalness on a 1–5 scale. Decision gate: does either provider clear "good enough for L2 learners"? If neither, postpone voice mode entirely until providers improve.

### Phase 1 — End-to-end audio loop (1 week)

WebSocket proxy in `server/chat.ts`. Single NPC, single session. Mic button → audio in → audio out. Persona prompt injected. **No structured signals yet.** Just "the player can talk to one NPC and hear them reply in Hebrew." Validates the latency and quality assumptions.

### Phase 2 — Function calls for concepts/triggers (3–5 days)

Add `mark_turn` tool spec, wire the engine to consume it, fire triggers, update progress panel. Behavior parity with text mode: a voice session produces the same structured artifacts.

### Phase 3 — Backup classification pass (2 days)

Post-turn Haiku call to recover missed `mark_turn` invocations. Merge with tool-call data. Probably required before any classroom test.

### Phase 4 — Per-NPC voices + editor support (3 days)

Add `voice_id` to `NPCEntity`, dropdown in the editor with preview button. Default voice fallback. Voice continuity test across scene reload.

### Phase 5 — UI polish (4–5 days)

Mic button, waveform, transcript caption toggle, mode banner, mode-toggle safety prompt, mobile audio handling, error states (no mic, API down, budget hit).

### Phase 6 — Production hardening (3–5 days)

Consent flow, per-session cost cap, daily budget alarm, idle-session timeout, reconnection, audio interrupt handling, export's per-turn `mode` field.

### Phase 7 — Optional follow-ons

- Audio clips in export (opt-in, with retention policy).
- "Voice preview" button per NPC in the editor.
- Per-class budget UI for teachers.
- Pre-recorded mock audio per mock entry (would re-enable mock + voice combo).

**Total before classroom-ready: ~3–4 weeks.** Phases 0–4 alone get you a usable demo.

---

## 14. Open questions to resolve before starting

1. **Provider** — OpenAI Realtime or Gemini Live? Decided after Phase 0.
2. **Mock + voice mutual exclusion** — accept it, or invest in pre-recorded mock audio for v1? (Recommend: accept the exclusion; defer pre-recorded mocks.)
3. **Audio in the export** — text transcript only, or include audio clips? (Recommend: text only by default; opt-in for audio with explicit retention.)
4. **Per-class budget enforcement** — UI control for teachers, or env var only? (Recommend: env var first, UI later.)
5. **Per-NPC voice continuity across scenes** — should two scenes that both reference an NPC named "Yael" share a voice? (Probably no — voices are per-scene-NPC, not per-name. But document the choice.)
6. **Consent flow specifics** — one-time scene-level, per-session, parental opt-in for minors? (Aligns with the teacher's school's policy; probably one-time at app load.)
7. **Languages other than Hebrew** — when does the model pick up the player's English fallback and respond in English? Today's text mode handles this gracefully via persona instructions; verify voice-mode behavior matches.
8. **What happens when the player goes silent for 5+ seconds mid-conversation?** Today's text mode is turn-based; voice has continuous flow. The NPC might prompt ("עוד משהו?"). The persona needs an instruction for handling silence.

---

## 15. Out of scope for this plan

These are tempting adjacent features that would expand scope materially. **Defer**:

- Voice cloning (curator records 30 seconds of their own voice, NPC speaks in it). Cool but every provider treats this as a premium tier and consent gets complicated.
- Real-time emotion detection from player audio. The model implicitly handles tone; explicit detection adds complexity for uncertain pedagogical value.
- Speaker diarization / multi-player voice (covered separately in the multiplayer roadmap).
- Offline / local Whisper-based voice as a privacy alternative. Worth considering after v1 ships, especially for school deployments with strict data policies.

---

## TL;DR

End-to-end speech-to-speech via OpenAI Realtime (or Gemini Live) replaces the text chat with continuous spoken Hebrew. Server proxies a WebSocket; the persona builder is reused; structured signals come back via function calls with a Haiku-based backup classifier. Mock mode and voice mode are mutually exclusive. Cost is ~$0.30/minute; budget caps are mandatory. Hebrew quality on L2 accents is the biggest unknown — start with a 1-day spike before committing. Total effort to classroom-ready: ~3–4 weeks.
