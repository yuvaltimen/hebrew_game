# Hebrew Language Learning Tool — Research & Direction

## Context

Build an educational tool for a Hebrew language teacher with a deep archive of past materials (quizzes, tests, essays, media). The goal is to **reduce the friction between student and language** — replacing handwritten essays and bubble-sheet multiple choice with real-time, immersive interaction.

The teacher's existing materials are an asset, not a constraint: they encode years of pedagogical judgment about what to teach, in what order, at what level. Whatever we build should treat that archive as the curriculum source of truth.

---

## Hebrew-Specific Considerations (Read First)

These shape every idea below. Skipping these means building something that works in English and breaks on Hebrew.

- **RTL rendering**: All UI must handle right-to-left text. Mixed Hebrew/English (common in vocab lists) is a known pain point in browsers — needs deliberate styling.
- **Nikud (vowel pointing)**: Beginners need vowel marks; intermediate/advanced read without them. The tool must toggle this per student level. Most Hebrew text on the internet is *unpointed* — adding nikud automatically requires a model or library (e.g., Dicta's Nakdan API).
- **Root morphology**: Hebrew words are built from 3-letter roots (שורש) with patterns (בניין). Vocabulary tools that just translate word-for-word miss the structural insight that makes Hebrew learnable.
- **TTS/STT quality**: Hebrew is a "second-tier" language for most providers. Worth auditing early:
  - **TTS**: ElevenLabs (good Hebrew voices), Google Cloud TTS (decent), OpenAI TTS (weak Hebrew).
  - **STT**: OpenAI Whisper handles Hebrew reasonably; Google STT also viable. Pronunciation scoring (not just transcription) is harder — may need Azure's pronunciation assessment or a custom approach.
- **Modern vs Biblical Hebrew**: Different vocabulary, syntax, and use cases. Confirm which the curriculum targets — most school programs are Modern Hebrew, but liturgical/text-study programs differ.

---

## Idea Space

Six directions, ordered roughly from "narrow and shippable" to "ambitious and open-ended." Most real products end up combining 2–3 of these.

### 1. Conversational Voice Tutor (real-time speech ↔ speech)

A student opens the app, picks a scenario ("ordering coffee in Tel Aviv," "arguing with a sibling," "job interview"), and has a spoken conversation in Hebrew with an AI partner that adapts to their level. Errors are surfaced gently — either mid-conversation or in a post-session review.

**What's required**
- STT (Whisper or similar) → LLM (Claude with Hebrew system prompt + level context) → TTS (ElevenLabs).
- Latency budget: under ~1.5s round-trip or it feels broken. This is the hardest engineering constraint.
- Level calibration drawn from the teacher's existing materials — e.g., "this student passed Unit 4, so vocabulary should be limited to Units 1–4."
- Pronunciation feedback (optional but high-value).

**Why it's promising**: directly addresses the "friction" problem. Speaking is the highest-anxiety, lowest-practice skill in classroom language learning.

**Why it's hard**: real-time voice UX is a real engineering project. Hebrew TTS naturalness is a wildcard.

---

### 2. Interactive Reader (existing essays/texts → immersive reading)

Take the teacher's existing reading materials — essays, news clippings, short stories — and render them as interactive documents: tap any word for translation, root, and grammatical form; hover sentences for audio playback; auto-generated comprehension questions inline; vocabulary the student has already mastered fades visually so they can see their progress.

**What's required**
- Ingestion pipeline: PDF/scan/photo → text (OCR; Hebrew OCR is decent now, Tesseract or Google Vision).
- Per-student vocabulary state (what they've seen, what they've mastered).
- Word-level lookup: dictionary API (Pealim, Morfix) or a self-hosted lexicon.
- Optional: TTS over selected passages.

**Why it's promising**: maximum reuse of existing materials with minimum teacher effort. Each existing essay becomes a 30-minute interactive session.

**Why it's hard**: OCR'ing handwritten Hebrew is still imperfect. Teacher may need to lightly clean ingested texts.

---

### 3. Roleplay & Scenario Generator (curriculum → immersive simulations)

Generate branching, choose-your-own-adventure scenarios in Hebrew, scoped to the vocabulary and grammar of a specific unit the teacher has already taught. The teacher uploads "Unit 6: at the doctor's office" and the tool produces 5 different scenario variants the student can play through.

**What's required**
- Curriculum parsing: extract target vocabulary and grammar from the teacher's existing unit materials.
- Scenario generation prompt that *constrains* output to that vocabulary set (this is the hard part — LLMs love to use words you didn't teach).
- Branching logic: typed or spoken responses move the story forward.
- Teacher review/approval flow before students see content (important for trust).

**Why it's promising**: turns one unit into infinite practice. Fun. Closes the gap between "knowing words" and "using words."

**Why it's hard**: vocabulary constraint enforcement is genuinely tricky. May need a post-generation filter that rewrites out-of-scope words.

---

### 4. Quiz/Test Reanimation (paper assessments → adaptive practice)

The teacher's existing quizzes and tests get ingested and transformed: multiple choice becomes spoken multiple choice (student hears and answers aloud); fill-in-the-blank becomes voice dictation; essay prompts become a 5-minute spoken response that the tool transcribes, scores, and returns feedback on.

**What's required**
- Ingestion of past assessments (OCR + light structure parsing).
- A small vocabulary of "question types" the system understands.
- Speech-based answering and scoring.
- Essay scoring is its own problem — Claude can rubric-grade against the teacher's criteria, but teacher should review until trust is established.

**Why it's promising**: directly addresses the user's stated friction ("handwritten essays, multiple choice"). High reuse of existing materials. Lowest creative ambition but highest leverage on existing assets.

**Why it's hard**: spoken essay scoring is a research problem. Start with simpler question types.

---

### 5. Media Comprehension (Israeli TV/music/news → comprehension exercises)

Pipe in authentic Hebrew media — YouTube clips, podcasts, news segments — and auto-generate dual-language transcripts, vocabulary previews, comprehension questions, and discussion prompts. Student watches a clip, the tool quizzes them on it.

**What's required**
- Whisper-based transcription of arbitrary Hebrew video/audio.
- Alignment of subtitles with playback.
- Difficulty estimation (vocabulary frequency analysis vs. student's known words).
- Content selection: either teacher-curated or pulled from a curated feed.

**Why it's promising**: authentic input is the gold standard in language acquisition research. Students remember the song lyrics, not the textbook.

**Why it's hard**: copyright and content sourcing. Difficulty calibration. Less reuse of teacher's existing materials.

---

### 6. Writing Coach (real-time written feedback)

Student writes in Hebrew (typed, with optional handwriting input on tablets); the tool gives immediate, granular feedback — not just "this is wrong" but "you used past tense here, but the sentence structure suggests you wanted future." Rewrite suggestions in three voices (formal, casual, simplified).

**What's required**
- Hebrew keyboard/IME support (browsers handle this fine, but UX needs care).
- LLM grammar critique with structured output (so feedback can be rendered inline, not as a wall of text).
- Optional handwriting recognition for tablet input (Apple Pencil + Hebrew handwriting is workable).

**Why it's promising**: writing is where errors crystallize. Real-time feedback is far more effective than red-pen-three-days-later.

**Why it's hard**: making feedback feel encouraging, not crushing. Tone matters here more than capability.

---

## How to Choose a Direction

Don't pick by which idea sounds coolest. Pick by which one *clears the fastest path to a real student using it for a real lesson.* The risks worth weighing:

| Dimension | What to ask |
|---|---|
| **Reuse of existing materials** | Does this turn the teacher's archive into leverage, or ignore it? Ideas 2 and 4 score highest here. |
| **Teacher effort to operate** | Will the teacher need to upload/configure things every week, or does it run on autopilot once set up? |
| **Student "wow" factor** | Will a student show this to a friend? Idea 1 (voice) and 3 (roleplay) score highest. |
| **Hebrew-language risk** | Does this depend on a capability (TTS naturalness, pronunciation scoring, OCR of handwriting) that's still rough in Hebrew? |
| **Scope of v1** | Can a useful version ship in 2–4 weeks? Or is the smallest useful version a 3-month project? |
| **Cost per student-hour** | Voice (STT + LLM + TTS) is ~$0.10–$0.50/hour at current API prices. Reading-based ideas are 10x cheaper. |

### A suggested validation sequence (cheap → expensive)

1. **Audit the archive.** Spend an hour with the teacher looking at her actual materials. Quantity, format (digital vs. scanned vs. handwritten), structure (organized by unit? by year?). This decision *alone* will narrow the direction.
2. **Talk to 2 students.** What's the worst part of how they currently learn? Listening? Speaking? Memorizing vocabulary? Writing? Build for the bottleneck they actually feel, not the one we assume.
3. **Audit Hebrew TTS/STT quality.** Spend $20 on ElevenLabs and Whisper. Run 10 sample sentences. Have the teacher rate naturalness. This single test gates ideas 1, 4 (voice), and 5.
4. **Build the smallest possible thing.** Pick one idea, scope to one unit of the teacher's existing material, build a single-student demo in 1–2 weeks. Watch a student use it.

### My read

If forced to pick a starting point: **Idea 2 (Interactive Reader) as the foundation, with Idea 1 (Voice Tutor) layered on top once foundational ingestion + per-student state exists.**

Reasoning:
- Idea 2 forces us to build the boring-but-essential infrastructure: ingesting the teacher's archive, modeling student state, handling Hebrew text correctly. That infrastructure is reusable.
- Idea 2 ships value in week 1 and gets the teacher invested early.
- Idea 1 is the more exciting product, but building voice-first means you skip the archive and end up with a generic Hebrew chatbot — which is not what the user is asking for.
- Once the reader exists and students are using it, the leap to "tap this paragraph to have a conversation about it" (a hybrid of 1+2) is small and naturally combines both directions.

---

## Open Questions for the Teacher

These should be answered before any code is written:

1. What student age range and proficiency level? (Hugely affects nikud, vocabulary, tone.)
2. Modern Hebrew, Biblical, or both?
3. How are existing materials stored — Google Drive, paper, Word docs, scanned PDFs?
4. Are students using this in class, at home, or both? (Affects whether we need teacher dashboards.)
5. Is this for her current students or also a potential product for other Hebrew teachers? (Affects multi-tenancy from day one.)
6. What does "success" look like in 3 months — a tool she uses with one class? Five classes? Something she can sell?
