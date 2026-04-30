# GAME.md — Hebrew, but you live in it

## The pitch

A browser-based 3D game. You spawn into a small, hand-built world — an apartment, a market stall, a back room of a bar, a rooftop garden. There's an objective on screen ("get Nurit to trust you with the key"). You walk (WASD) up to NPCs and press Space to talk. A real conversation begins — voice or text, in Hebrew. The NPC has motives, secrets, and a personality. They will not just hand you what you need. You have to *talk* your way to the objective.

The level ends not when you've answered questions correctly, but when you've made something happen in the world by speaking Hebrew to another mind.

This is the core inversion: **language is the controller**, not a thing to be tested. The game is fun if you don't speak Hebrew. It's fun if you're fluent. It scales because the NPCs scale.

---

## The example, expanded

> *"Pass a secret message from Yael to Nurit."*

You spawn in a sun-bleached courtyard. Yael is sitting on a bench reading. Nurit is across the courtyard at a small table, drinking coffee. There are two other NPCs around — a vendor selling fruit, a kid kicking a ball — neither of whom care about your objective, but both of whom you can talk to.

You walk up to Yael, press Space.

> **Yael:** *שלום. אתה מחפש מישהו?* ("Hi. Are you looking for someone?")

You ask about the secret. She's cagey. Maybe she asks who you are first. Maybe she asks why she should trust you. Maybe she tells you Nurit's been weird lately and asks if you noticed anything. If you push too hard or sound suspicious, she changes the subject. If you're patient — or charming, or persistent in plausible Hebrew — she eventually gives you the message.

You walk to Nurit. Press Space.

> **Nurit:** *מה?* ("What?")

She doesn't know who you are. You explain. You convey the message. If you mangle it, Nurit asks you to repeat. If you lie about it, Yael might come over later. If you deliver it well, the level completes.

The thing that makes this work: **there is no script.** Yael is a Claude agent with a persona, a secret, a trust state, and tools she can call to update the game world. Nurit is another agent. They don't know each other's prompts. They behave like people.

---

## The core loop

```
Spawn into a room with an objective
   │
   ▼
Explore (WASD) — read environmental text, eavesdrop, find clues
   │
   ▼
Approach NPC, press Space → conversation session opens
   │
   ▼
Speak Hebrew (voice or text). NPC responds in character.
   │
   ▼
NPC may: share info, refuse, demand something, change mood, give you an "item"
   │
   ▼
Use what you learned with another NPC, or return to the same one later
   │
   ▼
Objective resolves when world state matches the win condition
```

There are no XP bars. There are no streaks. There is a room, an objective, and people who can be talked to. That is the entire grammar of the game.

---

## Why this scales to any skill level (the central design problem)

The game must feel rewarding for someone who knows fifty Hebrew words *and* for someone who reads Haaretz. The trick is that **the same level form supports both ranges** — what changes is the depth of the interaction, not its shape.

### How scaling actually works

**The NPC mirrors the player's level.** Each NPC agent receives, as part of its system prompt, a continuously updated estimate of the player's Hebrew level. When the player types two-word fragments, the NPC speaks short, simple sentences and accepts simple replies. When the player writes nuanced Hebrew with idiom, the NPC matches — speaks faster, uses slang, expects subtlety, and may even gatekeep harder ("convince me in better Hebrew, ya habibi").

This means a beginner and an advanced player playing the same level have *structurally different conversations* but reach the same objective. Neither feels patronized. Neither feels locked out.

**The objective accepts a range of solutions.** "Pass the secret to Nurit" is satisfied if the player communicates the gist. A beginner might point and say *"יעל אמרה — מפתח אדום"* ("Yael said — red key"). An advanced player might weave the message into a casual conversation about Nurit's day. Both win. The post-level recap shows the player what *else* they could have done — not as a grade, but as a peek at what the language unlocks.

**No correctness checks. Ever.** There is no "wrong answer" buzzer. Misuse of grammar doesn't fail you — it might confuse the NPC, who will ask for clarification *in character*. That's the feedback. The NPC saying *"מה? לא הבנתי"* ("What? I didn't understand") is the gentlest correction loop in language pedagogy: it's exactly what happens when you talk to humans.

**A "help" affordance that doesn't break immersion.** Press Tab to see the last NPC sentence with optional translation, nikud, root analysis, and a suggested reply phrased at the player's level. The player chooses whether to use any of it. This is how beginners survive without being condescended to: the help is there, hidden, and self-served.

---

## NPC design — where the magic lives

Each NPC is a small Claude agent. The interesting work is what's in their head.

### Persona sheet (per NPC, authored by designer/teacher)

```yaml
name: יעל
age_register: 30s, casual modern Israeli
personality: warm but suspicious of strangers, observant, hates small talk
voice_style: short sentences, dry humor, drops final letters in casual speech
goals_in_scene:
  - find out who the player is before sharing anything
  - eventually pass the message to Nurit, but not directly
knowledge:
  - knows the secret (the message)
  - knows Nurit is avoiding the courtyard for a reason
  - knows the fruit vendor is Nurit's cousin
secrets:
  - the message itself: "המפתח האדום נמצא מתחת לעציץ"
  - trust required: 3 (out of 5)
voice (TTS): ElevenLabs voice ID xxx
```

### What the NPC agent can do

The agent isn't just a chatbot — it's an actor with hands. It has tool calls that mutate the game world:

- `share_knowledge(fact_id)` — tells the player something it knows
- `adjust_trust(delta, reason)` — moves the trust state up or down
- `give_item(item_id)` — hands the player a key, a note, a memory
- `receive_message(content)` — accepts information from the player into its memory
- `set_mood(mood)` — happy, suspicious, annoyed, charmed, scared
- `gesture(action)` — points at something, walks somewhere, looks away
- `mark_objective_progress(step)` — signals the game state machine

The level designer doesn't write conversations. They author **constraints and tools**, and the agent improvises within them. This is what makes the game open-ended: you can't predict the conversation, only the boundaries it operates inside.

### Calibrating the player's level

A separate background "calibrator" agent tags each player utterance with a rough CEFR-ish level (A1–C2) using:
- vocabulary range
- grammatical complexity
- idiom usage
- self-corrections
- response latency

A rolling estimate is passed to NPC agents as `player_level: B1` so they speak at B1+slight-stretch. This estimate updates continuously, never visibly. The player never sees a level — they just notice that the world starts speaking back faster, denser, slangier, the better they get.

---

## Visual & atmospheric direction

The user said: not cheesy. Roblox-adjacent but exciting and open. Reference points worth pulling from:

- **A Short Hike** — low-poly, warm color palette, tiny worlds that feel intimate.
- **Disco Elysium**'s isometric mood, but in 3D.
- **Hidden Folks** — handmade-feeling environments stuffed with detail.
- **Untitled Goose Game** — flat-shaded, expressive without realism.
- **Wandersong** / **Sayonara Wild Hearts** — color and atmosphere doing emotional heavy lifting.

What this looks like in practice:

- **Low-poly stylized characters** with strong silhouettes. Faces are simple but readable — emotion conveyed through pose and color, not facial rigging.
- **Environments with Hebrew everywhere.** Street signs, café menus, graffiti, books on tables, posters in the metro. None of it is forced — it's just the texture of being in a Hebrew-speaking place. The player picks up vocabulary by *living*, not by drill.
- **Strong lighting and palette per scene.** A late-afternoon courtyard is not lit like a kibbutz dining hall is not lit like a Tel Aviv dance floor. Mood does the work that "level design" does in other games.
- **Camera**: third-person over-the-shoulder, slight tilt, not isometric. Close enough that the NPC's face matters when you walk up.
- **No HUD when you don't need it.** Objective text fades after a few seconds. Re-summons with a key. The world is the interface.

---

## Conversation UX — the most important UI in the game

When the player presses Space near an NPC:

1. The world doesn't pause but quiets. Background NPCs continue their loops; ambient sound dips.
2. A small focused panel appears at the bottom of the screen — but the NPC's body and face stay visible above it.
3. Player chooses: **type Hebrew** or **hold-to-talk** (push-to-talk voice).
4. As the NPC responds, their voice plays (TTS) and a transcript fades in — *unpointed by default*, with a Tab toggle to add nikud, translation, and grammar.
5. To leave the conversation, the player walks away or presses Esc. The NPC reacts in-character to being walked away from.

Crucial: **the conversation is not turn-based with a "submit" button.** Voice mode allows interruption. Text mode allows incomplete sentences. The NPC may speak first if you've been silent. Real conversational rhythm is the goal.

---

## Tech stack (proposed)

| Layer | Choice | Why |
|---|---|---|
| 3D rendering | **React Three Fiber** (Three.js + React) | Mature ecosystem, good for stylized low-poly, declarative scene graph |
| Player movement | **Rapier** physics or simple kinematic controller | WASD doesn't need full physics — kinematic is lighter |
| Backend | **Bun** + WebSocket server | Low-latency conversation streaming |
| LLM | **Claude (Sonnet 4.6 for NPCs, Haiku for the calibrator)** | Sonnet has the persona-stability and tool-use chops; Haiku is cheap enough to run on every utterance for level estimation |
| Tool use | Claude tool calling, structured per-NPC | Each NPC's tools are scoped to what they can do in the world |
| STT | **Whisper API** (or `whisper.cpp` in-browser for privacy) | Hebrew transcription is solid |
| TTS | **ElevenLabs** Hebrew voices | Best naturalness available; per-NPC voice IDs let each character sound distinct |
| Asset pipeline | **Blender → glTF** for characters/props | Standard low-poly workflow; glTF loads natively in Three |
| Multiplayer (later) | Optional — single-player first | Multiplayer is a separate, much harder problem; defer |

---

## Difficulty without difficulty levels — concrete examples

The same level, "pass Yael's secret to Nurit," played by three different players:

**Beginner (A1):**
- Walks to Yael. Types: *"שלום. סוד?"* ("Hello. Secret?")
- Yael's agent sees A1 input, responds short and slow: *"איזה סוד?"* ("What secret?")
- After a few exchanges of pointing and short phrases, Yael shares the message in simple Hebrew with key words highlightable.
- Player walks to Nurit. Types: *"יעל אמרה: מפתח אדום, מתחת לעציץ"*. Nurit nods. Level complete.
- Recap shows the conversation, calls out three new vocabulary words, and *gently* hints that next time, asking *why* the secret matters might unlock more.

**Intermediate (B1):**
- Has a back-and-forth with Yael about who they are. Yael probes with a couple of questions. Player gives plausible answers in halting Hebrew.
- Yael shares the message, but also drops a hint: *"תגידי לה בשקט. היא תבין."* ("Tell her quietly. She'll understand.")
- Player relays it to Nurit, who reacts more warmly because the delivery felt human.
- Level complete with a "you noticed the tone hint" callout.

**Advanced (C1):**
- Realizes Yael is suspicious, builds rapport by mentioning the fruit vendor (whom they spoke to earlier and learned was Nurit's cousin).
- Yael, surprised, opens up. Shares the message *and* tells the player something they weren't expecting — a reason behind it.
- Player relays to Nurit with that context. Nurit reveals a follow-up that opens a side path.
- Level complete + side content unlocked.

**Same level. Same room. Same NPCs. Three completely different games, all in Hebrew, none of them feeling forced.**

---

## Level design philosophy

Levels are short (5–15 minutes), social, and built around *one verb*:

- **Persuade** — convince a bouncer to let you in
- **Mediate** — two NPCs are fighting; resolve it
- **Investigate** — something happened; piece it together by asking around
- **Deceive** — gain access by impersonating someone
- **Confess** — admit something to an NPC who'll only listen if you're sincere
- **Trade** — barter for an item with a vendor who wants something specific
- **Comfort** — an NPC is upset; figure out why and help

Note: none of these are "answer 10 questions correctly." Every objective is *something a person does in the world*. The Hebrew is the means.

Each level has a single setting (one room, one rooftop, one shop) — this keeps art scope tight and forces the design to focus on the social mechanic, not exploration breadth.

---

## MVP — what to build first

The smallest version of this that proves the concept:

1. **One room.** A courtyard. Three NPCs.
2. **One objective.** The Yael/Nurit example.
3. **WASD movement** in a static low-poly scene. No combat, no jumping, no inventory UI beyond a top-right line of text.
4. **Press Space to talk.** Text-only conversation in Hebrew (skip voice for v1 — voice is a quality-of-life upgrade, not a core mechanic).
5. **Each NPC is a Claude agent** with a persona sheet and 3–4 tool calls.
6. **Level state machine** that watches NPC tool calls and triggers win condition.
7. **Tab to translate** the last NPC line. No nikud, no fancy linguistics yet — just translation.
8. **Player level estimator** running silently, feeding NPC prompts.

That's it. No accounts, no progress save, no leaderboard, no other levels. One scene, three minds, one objective, end-to-end.

If a Hebrew teacher's student plays this for 15 minutes and walks away saying "I want another room," the concept is real. If they walk away saying "this is cute but," we learn what's missing before scaling.

---

## Open questions

These shape the build and should be answered before serious code is written:

1. **Voice in MVP, or text only?** Voice is the dream but adds STT latency, TTS cost, mic permissions, and a much harder UX. Text-first is faster to validate.
2. **Single-player only?** Multiplayer (the user mentioned "other NPC users" — clarifying: are these AI-driven, or also other humans?) is a different game architecturally. The pitch above assumes AI NPCs.
3. **Who authors levels?** If only the developer, we need maybe 10 levels for it to feel like a game. If the teacher (or eventually any teacher) can author them, the content scaling problem is solved — but we need an authoring tool, which is its own project.
4. **How "open" is open?** Can the player do things the designer didn't anticipate (steal an item, lie convincingly, go off-objective)? More freedom = more agentic NPCs = more compute, more unpredictability, more delight.
5. **What's the failure mode?** Can you "fail" a level, or just keep trying? Lean toward: you cannot fail, you only ever leave and come back. NPCs remember you.
6. **How is the teacher's curriculum represented?** The earlier draft of this project leaned heavily on her existing materials. Does this game pull vocabulary from her units (e.g., a "Unit 6: at the doctor's office" level), or is it standalone? Big design implication.
