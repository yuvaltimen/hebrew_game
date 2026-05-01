# Hebrew Game — Full Guide

A complete walkthrough for designing levels, playing them, and growing the system. The first half is for the teacher (or anyone authoring levels). The second half — the **Developer Roadmap** — is for whoever maintains and extends the codebase.

---

## Table of Contents

1. [How the game works (and what makes a good level)](#1-how-the-game-works)
2. [Tour of the level builder](#2-tour-of-the-level-builder)
3. [Worked example: building "The Café"](#3-worked-example-building-the-café)
4. [Worked example: beating "The Café"](#4-worked-example-beating-the-café)
5. [Patterns that work — practical level design tips](#5-patterns-that-work)
6. [Things that don't work (and why)](#6-things-that-dont-work)
7. [Developer roadmap](#7-developer-roadmap)

---

## 1. How the game works

The game is a small, hand-built world the player walks around in. They use **WASD** to move, walk up to a character, and press **Space** to start a conversation in Hebrew. The character is played by an AI agent. The player solves the level by talking to people — gathering information, building trust, delivering a message, persuading.

There are no quizzes. There are no right-or-wrong buzzers. The Hebrew is the *means*, not the test. A beginner can win a level using simple words; an advanced player can hold a long, nuanced conversation. The same level supports both.

### What you, the curator, specify

The system is designed so you specify **as little as possible**. The conversational craft — when characters drop hints, when they gate secrets, how they recover when the player is confused — is built into the engine through what we call **archetypes**. You pick an archetype for each character and the engine handles the rest.

You specify:

- **The setting** — a small map of tiles (stone, grass, walls, water).
- **The characters (NPCs)** — name, archetype, personality (called "disposition"), and what they know.
- **The facts** — small pieces of information characters can share or recognize. These are usually written in Hebrew.
- **The objective** — what the player is trying to do.
- **The grading metric** — how we measure success (currently: "fact delivered"; vocabulary scoring is on the roadmap).

You do **not** specify the conversation flow, the hint timing, the trust thresholds, the NPC's tone of voice, or the recovery behavior. Those come from the archetype.

### The four archetypes

Every NPC plays one of four roles:

| Archetype | What they do | Use them for |
|---|---|---|
| **secret_holder** | Knows information the player needs. Reluctant to share. Drops subtle hints when player is on the right track. Never flatly refuses. | The "interesting" character at the heart of the puzzle. |
| **secret_recipient** | Waiting for specific information from someone else. Recognizes when the player conveys it. Won't dispense info itself. | The destination of a messenger run. The character who makes the win condition trigger. |
| **helper** | Friendly. Knows context about the level. Shares hints freely when asked. Not the puzzle. | A guide rail. Use this to give players an "ask Maya" exit when they get stuck. |
| **bystander** | Off-quest. Casual chitchat. Doesn't know quest content. | Atmosphere. Fills out the world. |

### The four dispositions

Orthogonal to archetype — sets tone:

| Disposition | Feel | Effect on play |
|---|---|---|
| **warm** | Friendly, open | Gentler trust gates; quicker to relax with strangers |
| **reserved** | Brief, careful | Polite but slow to warm. Default for serious characters. |
| **suspicious** | Distrustful by default | Strict trust gates; demands the player demonstrate context |
| **jovial** | Humorous, casual slang | Light energy, playful banter |

Combine archetype × disposition for 16 distinct character flavors. A `secret_holder` who is `warm` is reluctant but kind — they *want* to tell you, just need a moment. A `secret_holder` who is `suspicious` makes you earn it.

### How a conversation actually goes

When the player presses Space and types something, the AI sees:

1. A long, stable description of who the NPC is (built from archetype + disposition + facts they know).
2. The conversation so far.
3. The current game state (trust level, what's been shared/received).
4. The player's new message.

It returns:

- **A spoken reply** in Hebrew (and an English translation the player can toggle on).
- **A facial expression** for the portrait.
- **A trust delta** — how much trust shifted this turn.
- **A list of facts shared this turn** — if any.
- **A list of facts received this turn** — if the player communicated something the NPC was waiting for.

When a `secret_recipient` reports it received the right fact, the level wins.

---

## 2. Tour of the level builder

Open the game in your browser. You'll see the **Start screen** with a list of levels. Click **+ New level** to enter the editor.

### The header

```
[← Back]  [Hebrew title]  [English title]  id: [slug]      [Save & Test] [Save]
```

- **Back** — returns to the start screen. If you have unsaved changes, you'll see "unsaved" highlighted.
- **Title (Hebrew, English)** — what the player sees on the start screen and at the top of the play screen.
- **id** — a short slug (lowercase, alphanumeric). The level is saved as `level_definitions/<id>.json`. You can edit this only when creating a new level — once saved, it's locked.
- **Save** — writes the current state to disk.
- **Save & Test** — saves and then immediately enters Play mode so you can try it.

### The map

Left side of the editor. A grid of tiles you can paint by clicking. The map starts as a 20×12 stone room with walls around the edge.

**Markers on the map:**

- **Yellow dot labeled "SPAWN"** — where the player appears when the level starts.
- **Colored circles** — NPCs. Each NPC's circle uses their theme color, with their Hebrew name underneath.

### The right panel — sections

#### Tools

Five brushes plus a spawn marker:

- **stone** — walkable floor (default).
- **grass** — walkable, decorative.
- **wall** — blocks movement. Used for room boundaries and obstacles.
- **water** — blocks movement. Use for fountains or decorative bodies of water.
- **⚐ spawn** — click the map to set where the player starts.

Click a brush, then click (or drag) on the map. Walls and water cannot be the player's spawn point or an NPC's position.

#### Objective

What the player is trying to do, in Hebrew and English, plus the **grading metric**:

- **Fact delivered** — *the only one with a working auto-win today.* The level wins when the chosen NPC receives the chosen fact. Use this for messenger puzzles and most social puzzles.
- **Vocabulary used** — saves a list of target Hebrew words. The runtime grader for this is on the roadmap; today it behaves like Free play.
- **Free play** — no win condition. Player can leave whenever. Good for open practice scenes.

#### NPCs

A collapsible list. Each row shows the NPC's name and current map position. Click a row to expand.

Inside an NPC:

- **Hebrew name** and **English name** — how they're shown in the game.
- **Archetype** — see table above. The hint underneath the dropdown explains what changes.
- **Disposition** — tone.
- **Theme** — six color swatches. Pick one.
- **Position** — click "Move" to enter placement mode, then click the map.
- **Knows** — checkboxes for which facts this NPC knows. A `secret_holder` shares these (when trust is high enough). A `helper` shares freely.
- **Expects** — checkboxes for which facts this NPC is *waiting for* the player to bring them. A `secret_recipient` triggers a win when they receive an expected fact.
- **Flavor** — optional sentence or two of extra character notes. *Most NPCs work fine without this.* Use sparingly.
- **🧪 Mock responses** — *only visible if you've enabled Designer Mode (see below).* Lets you stub canned NPC replies for fast level testing without the LLM.

#### Facts

A collapsible list. Each fact has:

- **id** — short machine name like `secret_message`. Lowercase, alphanumeric, underscores. NPCs reference facts by id in their Knows/Expects lists.
- **Hebrew label** and **English label** — short labels shown to the player as a chip when they "learn" the fact (e.g., "Yael's secret").
- **Hebrew content** and **English content** — the actual text. *This is what the AI character will literally say or recognize.* Make it specific and concrete.

The content is what matters most. If you write `המפתח האדום נמצא מתחת לעציץ`, that's the exact secret. The player has to communicate something close enough in meaning to win.

### Designer Mode (curator-only)

The level builder has a hidden curator-only feature called **Designer Mode**. It does two things students cannot access:

1. Adds a **🧪 Mock mode** toggle during play. When on, NPC replies come from canned, keyword-matched responses you author per NPC — no LLM call, no token cost, instant. Useful for verifying level flow before unleashing real students on it.
2. Adds a **🧪 Mock responses** section inside each NPC's editor row, where you author those canned replies.

**To enable:** on the start screen, click the small **"Designer access"** link below the tagline. A prompt appears asking for the **designer token** — a server-side secret your developer has set in the deployment's environment. Paste it. The link turns purple and reads **"🧪 Designer mode active — click to sign out."** The setting persists in your browser; sign out anytime via the same link.

**How it stays safe from students:** the token lives only in the server's environment. Without it, the toggle is invisible, the Mock Responses editor section doesn't render, and even if a student crafted a `mock:true` request manually, the server rejects it with `403`. Designer Mode is fully local to whichever browser has authenticated.

You'll see Designer Mode used throughout Step 7 of the next section and as **Path C** of the Café walkthrough.

---

## 3. Worked example: building "The Café"

Let's build a four-NPC level called **The Café**. The premise:

> *Dana and Erez were close friends. Years ago, Erez accidentally took Dana's grandmother's hand-written cake recipe — and Dana, hurt, never spoke to him again. Erez has been carrying the recipe (and the guilt) ever since. Maya, the café owner, knows the whole story and has been waiting for someone to bridge the gap. Today, the player walks in.*

The objective: get Erez to send Dana a message of apology, and deliver it.

### Step 1 — create the level

From the start screen click **+ New level**. The editor opens with a blank 20×12 stone room.

Set the titles:

- Hebrew title: `הקפה`
- English title: `The Café`
- id: edit if you want, e.g. `cafe`

Set the objective:

- Hebrew objective: `עזור לארז להעביר התנצלות לדנה`
- English objective: `Help Erez deliver an apology to Dana`

For the grading, leave **Fact delivered** selected. We'll fill in NPC and fact later.

### Step 2 — paint the map

Use the **wall** brush to outline a small café. Use **stone** as the floor. A simple layout:

- Walls all the way around.
- A horizontal wall in the upper-third of the room representing the **counter**, with a 2-tile gap as the entrance to the bar area.
- A small **water** tile in the corner — a decorative fountain.
- A few **grass** tiles in another corner — a planter.

Don't overthink the geometry. It's a stage, not a floorplan.

Click ⚐ **spawn** and place the player near the entrance (south-center).

### Step 3 — define the facts

Open the **Facts** panel and add three facts.

**Fact 1**:
- id: `recipe_history`
- Hebrew label: `הסיפור עם המתכון`
- English label: `The recipe story`
- Hebrew content: `ארז לקח בטעות לפני שנים את המתכון של סבתא של דנה`
- English content: `Erez accidentally took Dana's grandmother's recipe years ago`

**Fact 2**:
- id: `apology_message`
- Hebrew label: `התנצלות מארז`
- English label: `Erez's apology`
- Hebrew content: `אני שומר על המתכון. אני מצטער. אני רוצה להחזיר אותו`
- English content: `I've been keeping the recipe. I'm sorry. I want to give it back`

**Fact 3**:
- id: `dana_avoids_erez`
- Hebrew label: `דנה נמנעת מארז`
- English label: `Dana avoids Erez`
- Hebrew content: `דנה לא מדברת עם ארז כבר שנים`
- English content: `Dana hasn't spoken to Erez in years`

### Step 4 — add the NPCs

#### Maya, the café owner (the helper)

Click **+ Add NPC**.

- Hebrew name: `מאיה`
- English name: `Maya`
- Archetype: **helper**
- Disposition: **jovial**
- Theme: pick the **Mustard** swatch (warm yellow).
- Knows: check `recipe_history` and `dana_avoids_erez`
- Expects: leave empty
- Flavor (optional): `Café owner. Has known Dana and Erez since they were teenagers. Quietly waiting for someone to break the ice.`
- Click **Move** and place her **behind the counter**.

#### Erez (the secret holder)

Click **+ Add NPC** again.

- Hebrew name: `ארז`
- English name: `Erez`
- Archetype: **secret_holder**
- Disposition: **reserved**
- Theme: **Slate** (cool blue-gray).
- Knows: check `apology_message`
- Expects: leave empty
- Flavor: `Sitting alone at the counter. Has been carrying the recipe and the guilt for years. Won't talk about it without context — but if the player demonstrates they know the history, his guard drops.`
- Place him **at the counter**, near Maya.

#### Dana (the secret recipient)

- Hebrew name: `דנה`
- English name: `Dana`
- Archetype: **secret_recipient**
- Disposition: **suspicious**
- Theme: **Crimson**.
- Knows: leave empty
- Expects: check `apology_message`
- Flavor: `Sitting at a corner table reading. Hurt, guarded. Doesn't expect anything from anyone. If someone genuinely conveys an apology from Erez, her wall comes down — slowly.`
- Place her **at a corner table**, far from the counter.

#### Gil, the bystander

- Hebrew name: `גיל`
- English name: `Gil`
- Archetype: **bystander**
- Disposition: **warm**
- Theme: **Olive**.
- Flavor: `Reading a newspaper. Comes here every morning. Knows nothing about Dana or Erez.`
- Place him at another table, somewhere neutral.

Why include Gil at all? Because a flat 3-NPC scene with all three plot-critical doesn't feel like a real café. Gil gives the world texture and gives the player a "safe" character to bump into without breaking the puzzle.

### Step 5 — set the grading

Back to **Objective** in the panel:

- Grading metric: **Fact delivered**
- Deliver to NPC: **dana**
- Which fact: **apology_message**

This means: the level wins when Dana acknowledges receiving the apology message.

Notice that the editor lets you save inconsistent setups — for instance, picking a fact that no NPC `expects`. The save will succeed, but the level will be unwinnable. The validator checks that fact and NPC IDs exist; semantic correctness is your call.

For this level: confirm Dana's **Expects** list contains `apology_message`. If you forgot, the level can't be won.

### Step 6 — save

Click **Save**. The file `level_definitions/cafe.json` is written to disk.

### Step 7 (optional but recommended) — author mock responses for fast testing

If Designer Mode is enabled (Section 2), this step is where you stub out the level's critical path so you can verify the flow without spending tokens or waiting for the LLM. Skip this if you'd rather jump straight into a real conversation.

Each plot-critical NPC needs at least two mock responses: one that hits the trigger phrase you'd expect a player to use, and a **catch-all** (empty keywords) so unmatched messages still get a sensible canned reply.

**For Erez** (the secret holder):
1. Expand his row in the NPC list.
2. Expand the **🧪 Mock responses** section.
3. Click **+ Add mock response**:
   - Trigger keywords: `מאיה, recipe, מתכון, dana, דנה`
   - Hebrew reply: `תקשיב... זה נכון. אני שומר את המתכון. אני מצטער, אני רוצה להחזיר.`
   - English reply: `Listen — it's true. I have the recipe. I'm sorry, I want to give it back.`
   - Mood: surprised
   - Trust delta: +2
   - **Shared facts: check `apology_message`** ← *this is the load-bearing field.* Without checking it, the engine doesn't record that the fact was revealed, no chip appears, and the win condition can never trigger.
4. Click **+ Add mock response** again, this time a catch-all:
   - Trigger keywords: leave empty
   - Hebrew reply: `סליחה, האם אנחנו מכירים?`
   - English reply: `Sorry, do I know you?`
   - Mood: reserved

**For Dana** (the secret recipient):
1. Add a mock with triggers `מצטער, sorry, מתכון, recipe, ארז, erez`:
   - Hebrew reply: `אז זה היה ארז כל הזמן... הבנתי.`
   - English reply: `So it was Erez all along... I understand.`
   - Mood: surprised
   - Trust delta: +1
   - **Received facts: check `apology_message`** ← *this is the field that triggers the win.* Without it, Dana's reply might feel right narratively but the level won't end.
2. Add a catch-all with empty keywords and a brief, in-character reply.

**For Maya** (the helper):
1. Add a mock with triggers `שלום, hello, who, מי, ארז, erez, דנה, dana`:
   - Hebrew reply: `אלה דנה וארז. סיפור ארוך — הם היו חברים פעם.`
   - English reply: `That's Dana and Erez. Long story — they used to be friends.`
   - Mood: warm
   - **Shared facts: check `recipe_history` and `dana_avoids_erez`**

You can ignore Gil — he's a bystander, not on the critical path. If a player happens to talk to him during a mock test, they'll get the catch-all "no canned response defined" fallback, which is fine.

**Order matters.** The matcher walks each NPC's mock list top-to-bottom and returns the first whose keywords appear in the player's message. Use the **↑** arrows to reorder. Put your most specific triggers first; catch-alls always last.

Click **Save** again — mock responses are part of the level data, written to `level_definitions/cafe.json`.

### Step 8 — test

Click **Save & Test** to enter Play mode. You'll spawn at the entrance.

If Designer Mode is on, you'll see a **🧪 Mock OFF** button in the top-right corner of the play area. Click it once — it turns purple and reads **🧪 Mock ON**. From now on, every chat is canned (no LLM, no cost). The chat panel itself shows a purple "Mock mode" banner so you never lose track of which mode you're in.

Walk through your level:

1. Talk to Maya, type `שלום` → she replies, `recipe_history` and `dana_avoids_erez` chips appear in the right panel.
2. Talk to Erez, type `מתכון` → he gives the apology speech, the gold **secret** card slides into the panel with **"↪ Deliver to: דנה"**.
3. Walk to Dana, type `מצטער` → recognition reply, the secret card transitions to the green **"Delivered ✓"** state, the win screen appears.

Total time: ~30 seconds. If any step misfired, you know exactly which NPC's mock to fix — most often it's a missing checkbox in the `shared_facts` / `received_facts` lists.

When the mocked flow works, click 🧪 again to flip Mock OFF, hit reset on the win screen, and play through with real Hebrew. That's the level your students will see.

---

## 4. Worked example: beating "The Café"

Now you (or a student) plays the level. Here's a typical playthrough — a beginner's path and an advanced path side by side, both winning.

### The opening

You spawn near the entrance. You see four characters scattered around. Walking up to anyone gives the prompt **[SPACE] לדבר**. There's no signpost telling you who to talk to first. **That's intentional.** Wandering is part of the game.

### Path A — the beginner

A beginner with maybe 50 Hebrew words plays this way:

**1. Walks up to Gil first** (he's nearest the door). Tries `שלום, מה קורה?`. Gil chats about the weather and his newspaper. No useful info, but the player gets warm-up Hebrew practice.

**2. Walks to the counter, talks to Maya.**
- Player: `שלום. מי אלה?` *(Hello. Who are these?)* — pointing-style basic Hebrew.
- Maya, as a `helper`/`jovial`, responds at the player's level: short and warm. `אלה דנה וארז. סיפור ארוך, אבל הם היו חברים פעם.` *(That's Dana and Erez. Long story — they used to be friends.)*
- The player keeps asking. Maya, since she's a helper with no trust gate, shares both `recipe_history` and `dana_avoids_erez` over a few short turns. The two facts now appear as **chips at the top of the screen** — visible vocabulary the player has acquired.

**3. Player walks to Erez** (the secret_holder).
- Player: `שלום ארז.`
- Erez, `reserved`, replies briefly. `שלום.`
- Player: `מאיה אמרה לי על המתכון.` — a short, broken sentence in Hebrew, but it conveys context.
- This is the moment Erez's archetype is designed for: the player has demonstrated context. Erez's trust climbs to 2 over a couple of turns. He says something like `אני יודע. אני שומר אותו. אני מצטער` — and the engine records `shared_facts: ["apology_message"]`. The chip "התנצלות מארז" appears at the top of the screen.

**4. Player walks to Dana.**
- Player: `שלום. ארז אמר לי משהו.`
- Dana, `suspicious`, looks up. `מה?`
- Player: `הוא מצטער. הוא רוצה להחזיר את המתכון.`
- Dana's archetype recognizes that the player has communicated the content of `apology_message`. She sets `received_facts: ["apology_message"]` in her response. Her reply softens — surprise, then quiet relief. The win screen appears.

A beginner might use 40 words across the whole level. They still win.

### Path B — the advanced player

An advanced speaker plays the *same level* differently:

**1. Goes straight to Erez** (or Dana). Tries to get the secret from Erez cold, with no context. Erez is `suspicious-leaning reserved` and pushes back: `סליחה, האם אנחנו מכירים?` *(Sorry, do I know you?)*

**2. Realizing they need a way in, walks to Maya**, has a 5-minute conversation about the history of the café. Maya shares the recipe story, but also drops something not strictly required for winning — a personal observation about how Dana looks tired. The advanced player can pursue that thread or not.

**3. Returns to Erez with idiomatic Hebrew**. *"שמעתי שמאיה סיפרה לך. זה נושא רגיש."* Trust jumps. Erez's reply is longer, more vulnerable, includes a small detail not in the literal fact (e.g., that the recipe is in his coat pocket). The advanced player gets more story.

**4. Walks to Dana**, conveys the apology with care: not just the content but the framing — that Erez has been carrying it for years. Dana's recognition response is warmer and longer. Win.

**Same level. Same NPCs. Same win condition. Two completely different conversations.** That's the goal.

### Path C — testing flow in Mock Mode (curator only)

If you completed Step 7 above, here's what your test playthrough looks like:

1. From the start screen, click **Play** on The Café. Spawn near the entrance.
2. Click **🧪 Mock OFF** in the corner. It flips to **🧪 Mock ON** (purple).
3. Walk to Maya, press Space. The chat panel shows a purple "Mock mode" banner. Type `שלום` and send. Instant canned reply; the **recipe story** and **Dana avoids Erez** chips appear in the right panel.
4. Walk to Erez. Type `מתכון`. Instant canned apology; the gold **secret card** slides in with **"↪ Deliver to: דנה."**
5. Walk to Dana. Type `מצטער`. Instant recognition reply; the secret card transitions to **"Delivered ✓"** in green. Win screen.

Around 30 seconds, no Hebrew skill required, no LLM tokens spent. If any step fails, the failure is **in your level data**, not in the model:
- Chip didn't appear after Maya? → check that `shared_facts: ["recipe_history", "dana_avoids_erez"]` is checked in Maya's mock.
- Erez gave the catch-all reply instead of the apology? → check the keyword you typed is actually in his mock's trigger list (or add it).
- Dana acknowledged but win didn't trigger? → check Dana's `expects` list contains `apology_message` AND her mock's `received_facts: ["apology_message"]` is checked.

Mock mode separates "is the level shape right?" from "does the model behave?" — two different debugging tasks. Mock mode tests the first; turn it off to test the second.

### Why this level is more complex than the courtyard

- **More NPCs** (4 vs 3).
- **A required dependency** between characters (you can't get the apology without the context).
- **A misleading default** — the suspicious NPC (Dana) is the easy character to walk up to first, but talking to her cold goes nowhere. The helper is the hidden first move.
- **A bystander** (Gil) who exists only for atmosphere, teaching the player not to assume every character is plot-critical.

---

## 5. Patterns that work

Patterns that produce playable levels:

### The triangle

Three plot-critical NPCs in a triangle: a `secret_holder`, a `secret_recipient`, and a `helper` who unlocks the holder. This is the courtyard pattern, and it's the most reliable shape. Add a `bystander` or two for atmosphere.

### The chain

Two `secret_holders` in sequence. The first holds a fact that, when used as context with the second, unlocks the actual quest item. Erez in the Café example is a chain because he requires Maya's context.

### The decoy

A character who *seems* important but is actually a `bystander`. Teaches the player not to grind every NPC for clues.

### Disposition mismatch

A `secret_holder` with a `warm` disposition feels different from one with a `suspicious` disposition. Mix and match for variety. A village of all-suspicious NPCs gets exhausting; a village of all-warm NPCs is too easy.

### Fact specificity

The Hebrew content of a fact is the exact thing the player has to communicate. Concrete, short content (`המפתח האדום מתחת לעציץ`) is easier to grade than vague content (`משהו על מפתח`). Aim for one clear sentence.

### Trust through context, not flattery

The engine raises trust when the player demonstrates context (mentioning other characters, showing they know the situation). It's *not* a sycophancy meter — saying `אני אדם טוב` doesn't help. Designs that reward the player for piecing things together feel earned.

### Mock-mode test patterns

When you author mock responses for testing, focus on the **critical path** — the sequence of events that must succeed for the level to be winnable:

- **The reveal**: a mock on every `secret_holder` whose `shared_facts` checkbox includes the fact the player needs to learn. Without this, no chip ever appears in the panel.
- **The recognition**: a mock on every `secret_recipient` whose `received_facts` checkbox includes the win-condition fact. Without this, the win never triggers no matter what the player says.
- **The catch-all**: an entry with empty `when` keywords on each plot-critical NPC, returning a benign in-character reply. Without this, an unmatched message gets the engine's default `[mock] no canned response defined` placeholder — that's fine for development but breaks immersion if you're showing the level off.

Don't bother mocking helpers and bystanders unless they're load-bearing — they're not on the critical path, and the LLM handles them well at zero added complexity.

A useful test discipline: **author mocks BEFORE first turning Mock mode on.** That way your first playthrough is also your first test of whether the mocks themselves are correct — you find both kinds of bugs (level design + mock setup) in one pass.

---

## 6. Things that don't work

A few patterns to avoid:

### Dead-end personalities

A `secret_holder` who is `suspicious` AND has no other characters who can give the player context. The player has no path forward except to guess — frustrating. Always pair a `secret_holder` (especially a suspicious one) with a `helper` who knows enough to unlock them.

### Too many facts

If you have ten facts and three NPCs, the model has trouble keeping them straight. Aim for 1–3 facts per NPC. Fewer facts, more focused conversations.

### Long flavor text

The flavor field is for *additional* notes. If you find yourself writing a paragraph there, you're probably trying to override the archetype — which means the archetype isn't right. Pick a different archetype.

### Vague objectives

`עזור לאנשים` ("Help people") doesn't give the player anywhere to start. `מצא את המפתח האדום של דנה` ("Find Dana's red key") tells them what to look for. Concrete > abstract.

### Rebuilding the courtyard

It's tempting to copy the courtyard's exact structure. Resist. Different objectives, different rooms, different NPC count. The variety is what makes a curriculum.

---

## 7. Developer roadmap

The current builder is intentionally minimal. It's a scaffolding for future expansion. Below are the directions that would meaningfully extend it, ordered roughly by leverage-vs-effort.

### Tier 1 — high leverage, low effort

1. **Per-fact trust thresholds.** Today, all of an NPC's `knows` facts share the archetype-default threshold. Lift this into level data: `trustToShare: { secret_message: 3, casual_fact: 1 }`. Already half-built (the field existed in the original schema before being collapsed into the archetype default — pull it back).

2. **Map dimensions in the editor.** Currently new levels are fixed at 20×12. Add width/height controls in the header. Validation already supports rectangular grids of any size.

3. **Map presets / starter shapes.** Empty room, courtyard, hallway, T-junction. Reduce the cognitive overhead of starting from a blank canvas. Implementation: a small dropdown that fills `tiles` from a template.

4. **Level export/import.** A "Download JSON" button on each level card and an "Upload JSON" on the start screen. Makes it possible for teachers to share levels via email or a shared folder. The validator already exists server-side; reuse it.

5. **Real-time validation in the editor.** Show inline warnings for unwinnable setups: e.g., "Dana expects `apology_message` but no NPC knows it" or "win condition targets a fact that no NPC expects." Keep it as warnings, not errors — sometimes you're mid-edit.

6. **Lock down editor write routes.** Today `POST/PUT/DELETE /api/levels` are open to anyone with the URL — only mock-mode and the Mock Responses editor section are gated by the designer token. The same `isDesigner(req)` middleware that protects mock chat should wrap level-editing routes (~6 lines). Without this, a curious student could delete the courtyard or save a level with garbage in it. Read endpoints stay open — students need them.

7. **Mock-mode validation pass.** Static check before save: warn if the level's grading-target fact has no mock that sets `received_facts` on the recipient, or if any `secret_holder`'s mocks never set `shared_facts`. Catches the most common mock-authoring mistakes without running a playthrough.

### Tier 2 — meaningful but bigger

6. **Vocabulary grading at runtime.** When `grading.type === "vocabulary_used"`, score conversations against `targetWords`. Two implementations:
   - **Cheap**: regex/lemma match on the player's messages after the level ends.
   - **Better**: a separate "grader" Claude call after each player message that returns `{ words_used: string[], confidence: number }`. The win condition becomes "all target words used at least N times." Show a sidebar of "still need: X, Y, Z" so the player knows what to practice.

7. **Grammar pattern grading.** Same shape as vocabulary, but the targets are patterns: "use binyan נפעל at least 3 times" or "use future tense in ≥ 5 sentences." Requires a grader prompt that does morphological analysis. Whisper can do the lift.

8. **Auto-test harness.** Simulate a playthrough by piping a "test player" agent against the level's NPCs and verifying the win condition triggers. Run on every save. Gives the curator confidence that their level is solvable without playing it themselves.

9. **NPC asset bank.** Today portraits are SVG primitives keyed off NPC `id` (Yael, Nurit, Tamar each have a hand-coded hair shape). Generalize to:
   - A `portraitStyle` field on `NPCDefinition` with values like `"hair_long_wavy"`, `"hair_short_bob"`, `"hair_bun"`, etc.
   - The portrait component picks a hair shape from this enum, not the id.
   - The editor exposes it as another swatch picker.

10. **Decorative props.** Currently the only "decor" is grass and water tiles. Add non-walkable props: chairs, tables, planters, books, paintings. They render but don't affect collision (chairs and tables can be on stone tiles). Just visual richness.

### Tier 3 — significant new directions

11. **Multi-room levels.** A level with two rooms connected by a doorway. The player walks through the doorway, the camera (or scene) transitions. Implementation: each room is a separate tile grid; connections are a list of `{ fromRoom, fromTile, toRoom, toTile }`. NPCs are scoped to a room.

12. **Branching narrative.** Multiple win conditions per level. Player can choose to side with one character or another. Implementation: replace `grading: GradingMetric` with `grading: GradingMetric[]` and a "first one to trigger wins" semantic. Show post-win recap that's specific to which branch the player took.

13. **Conversation memory across levels.** A player who succeeds at the courtyard should be remembered when they walk into the café. Implementation: a player profile (name, level history) passed into NPC system prompts so characters can reference past events. Powerful but requires schema work.

14. **Voice (STT + TTS).**
    - **STT**: Whisper API for player input. Push-to-talk via spacebar-hold.
    - **TTS**: ElevenLabs for NPC replies. Per-NPC voice IDs to give characters distinct sounds.
    - The portrait already animates a "speaking" mouth during loading — wire it to actual audio playback.

15. **Asset import.** Let the curator upload custom NPC sprites (or art generated externally). Today everything is SVG primitives. Image upload + a small image asset manager. Keep the SVG portraits as the default fallback.

### Tier 4 — research-leaning

16. **Natural language level authoring.** A teacher writes a paragraph: *"A small library. The librarian Adi knows where a stolen book is hidden but won't say without a password. The thief, Roni, will give the password if convinced his friend Lior is in danger."* The system generates a level from that. Possible with a structured-output Claude call against the LevelDefinition schema. Probably needs human review of the output before saving.

17. **Conversation analytics for curators.** Heatmap of where players got stuck (turns spent per NPC, conversations that ended without progress). Feeds back into level design. Server-side: log conversations (with consent) and aggregate.

18. **Procedural decoration.** Given a tile grid, auto-place props in plausible locations (chairs near tables, plants near walls). Reduces curator effort to make a scene look populated.

19. **Multiplayer levels.** Two students play simultaneously. One is an NPC (e.g., the message recipient) being played by the other student. Real Hebrew between two real humans, with the system providing scene framing.

20. **Curriculum integration.** Levels organized into units that map to a Hebrew course's syllabus. Per-unit vocabulary and grammar targets, automatic prerequisites, progress tracking. This is the "product" version of the tool.

### Architectural notes for whoever picks this up

The codebase is small and the boundaries are clean — this is the time to add structure rather than later. A few notes:

- **Levels are pure data.** `LevelDefinition` (in `src/types.ts`) is the contract. Everything that consumes a level (engine, renderer, chat server) reads it as data. Don't add level-specific code anywhere else; if you need new behavior, extend the schema.

- **Personas are the engine's brain.** `server/personas.ts` is where the conversational craft lives. When you want to change how the game *feels*, edit the archetype/disposition templates here. Every level inherits the change. Do NOT push behavior into individual level files.

- **The frontend has no level store.** Levels are loaded from `/api/levels` at runtime. The static `LEVELS` registry is gone. If you add a new built-in level, add it to `SEEDS` in `server/levels.ts` so it gets seeded into `level_definitions/` on first boot.

- **The chat server is stateless.** Game state lives in React; the server gets it via `ChatRequest`. This makes scaling trivial later (no sticky sessions, no per-game database) but means every chat call carries full conversation history. When this becomes a problem, switch to Anthropic's [conversation compaction](https://platform.claude.com/docs/en/build-with-claude/compaction) (built into the API).

- **The structured-output schema is generated per-NPC.** `buildSchema` in `server/chat.ts` constrains `shared_facts` and `received_facts` to the NPC's actual fact IDs (via JSON Schema enums). This prevents the model from inventing fact IDs. Preserve this when you extend the response shape.

- **Prompt caching is set on the system prompt** (`cache_control: ephemeral`). Multi-turn conversations with the same NPC pay only cache-read cost on the persona. If you make the persona dynamic (e.g., changing per-turn based on game state), you'll lose this — keep volatile state in the user message instead.

- **Designer auth is a single shared token, not user accounts.** `process.env.DESIGNER_TOKEN` is the one secret; the curator pastes it once via the frontend's `authenticateDesigner()` helper which stores it in `localStorage` and injects it as `X-Designer-Token` on outbound requests. The server's `isDesigner(req)` constant-compares the header. If you ever need per-user auth (multiple teachers, role separation), this is where to swap it — every check goes through `isDesigner()`.

- **Mock mode is a server-side branch.** `server/chat.ts` short-circuits to `buildMockResponse()` (in `server/mocks.ts`) when `req.mock === true` AND the request passes the designer header check. The frontend toggle is convenience; the security is at the server. Don't add mock-trigger UI without keeping the server gate.

---

## Appendix — file map

```
education_ai/
├── GUIDE.md                       This document
├── GAME.md                        Original design doc
├── README.md                      Setup / running
├── package.json
├── level_definitions/             ← Levels live here. courtyard.json is seeded.
│   └── *.json
├── server/
│   ├── index.ts                   Express + routes (chat, levels CRUD, designer/auth)
│   ├── chat.ts                    Calls Claude with structured outputs; branches to mocks if req.mock
│   ├── personas.ts                ★ Archetype/disposition templates — the engine's "brain"
│   ├── mocks.ts                   Keyword-matched canned-response builder (Mock mode)
│   └── levels.ts                  File-backed level store
├── src/
│   ├── types.ts                   ★ LevelDefinition + the level contract
│   ├── seedLevels/courtyard.ts    Built-in level (seeds courtyard.json)
│   ├── pages/
│   │   ├── StartScreen.tsx        Level list + Designer access link
│   │   ├── PlayScreen.tsx         Game loop + 🧪 Mock toggle (designer-only)
│   │   └── Editor.tsx             ★ The level builder
│   ├── components/
│   │   ├── editor/                Map editor, NPC form, fact form, objective form, MockResponseList
│   │   ├── ChatPanel.tsx          Chat overlay (renders Mock-mode banner when active)
│   │   ├── ProgressPanel.tsx      Always-visible right sidebar (objective + learned facts + secret)
│   │   ├── NPCPortrait.tsx
│   │   ├── GameView.tsx
│   │   └── ...
│   ├── engine/                    Pure game-engine functions
│   ├── api/                       Frontend API clients (chat, levels, designer)
│   └── App.tsx                    Top-level routing
```

Files marked ★ are the high-leverage edit points. If you want to change game feel, start with `personas.ts`. If you want to change what curators specify, start with `types.ts`.
