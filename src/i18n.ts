// Tiny per-scene i18n layer. Direction is baked into scene.language;
// student-facing UI chrome (banners, button labels, placeholders, empty
// states) is pulled from a per-language string table. English is the
// fallback — for any language we haven't translated the chrome into, the
// student still sees working UI in English while the conversation itself
// runs in the scene's language.

import type { SceneDefinition, SceneLanguage } from "./types";

export type Direction = "ltr" | "rtl";

export function dirOf(scene: SceneDefinition | SceneLanguage): Direction {
  const lang = "language" in scene ? scene.language : scene;
  return lang.direction;
}

// The direction opposite the scene's. Useful for the teacher-translation
// sub-line in the chat panel (always a gloss in the teacher's language).
export function oppositeDir(scene: SceneDefinition | SceneLanguage): Direction {
  return dirOf(scene) === "rtl" ? "ltr" : "rtl";
}

// Locale-aware lowercasing for keyword matching. `toLowerCase()` gets Turkish
// `İ` wrong; `toLocaleLowerCase(locale)` doesn't.
export function localeLower(s: string, scene: SceneDefinition | SceneLanguage): string {
  const lang = "language" in scene ? scene.language : scene;
  try {
    return s.toLocaleLowerCase(lang.code);
  } catch {
    return s.toLowerCase();
  }
}

type UIKey =
  | "mock_banner"
  | "llm_banner"
  | "send"
  | "input_placeholder"
  | "empty_chat"
  | "spoken"
  | "not_yet"
  | "learned"
  | "conveyed"
  | "bookmarks"
  | "objective"
  | "people"
  | "holding"
  | "player"
  | "mock_fallback"
  | "server_error"
  | "waiting"
  | "mission_complete";

type StringTable = Record<UIKey, string | ((...args: string[]) => string)>;

const EN: StringTable = {
  mock_banner: "🧪 Demo mode — pre-authored replies",
  llm_banner: "🤖 Live mode — Claude replies in real time",
  send: "Send",
  input_placeholder: "Type something...",
  empty_chat: (npc: string) => `[${npc} is waiting for you to say something...]`,
  spoken: "spoken",
  not_yet: "not yet",
  learned: "Learned",
  conveyed: "Conveyed",
  bookmarks: "Bookmarks",
  objective: "Objective",
  people: "People",
  holding: "Holding",
  player: "Player",
  mock_fallback: "[mock] no canned response for that input",
  server_error: "[Server error]",
  waiting: "...",
  mission_complete: "Mission complete",
};

const HE: StringTable = {
  mock_banner: "🧪 מצב הדגמה — תגובות מוכנות מראש",
  llm_banner: "🤖 מצב שיחה אמיתי — Claude משיב בזמן אמת",
  send: "שלח",
  input_placeholder: "כתוב משהו...",
  empty_chat: (npc: string) => `[${npc} מחכה שתגיד משהו...]`,
  spoken: "שוחחת",
  not_yet: "עדיין לא",
  learned: "למדתי",
  conveyed: "מסרתי",
  bookmarks: "סימניות",
  objective: "משימה",
  people: "דמויות",
  holding: "מחזיק",
  player: "שחקן",
  mock_fallback: "[מוק] לא הוגדרה תגובה למילים האלה",
  server_error: "[שגיאה בחיבור לשרת]",
  waiting: "...",
  mission_complete: "המשימה הושלמה",
};

const ES: StringTable = {
  mock_banner: "🧪 Modo demo — respuestas pregrabadas",
  llm_banner: "🤖 Modo real — Claude responde en tiempo real",
  send: "Enviar",
  input_placeholder: "Escribe algo...",
  empty_chat: (npc: string) => `[${npc} está esperando que digas algo...]`,
  spoken: "hablado",
  not_yet: "aún no",
  learned: "Aprendido",
  conveyed: "Transmitido",
  bookmarks: "Marcadores",
  objective: "Objetivo",
  people: "Personas",
  holding: "Llevas",
  player: "Jugador",
  mock_fallback: "[simulado] no hay respuesta para esa entrada",
  server_error: "[Error del servidor]",
  waiting: "...",
  mission_complete: "Misión cumplida",
};

const AR: StringTable = {
  mock_banner: "🧪 وضع العرض — ردود مُعدّة مسبقًا",
  llm_banner: "🤖 وضع حقيقي — Claude يرد في الوقت الفعلي",
  send: "إرسال",
  input_placeholder: "اكتب شيئًا...",
  empty_chat: (npc: string) => `[${npc} في انتظار أن تقول شيئًا...]`,
  spoken: "تحدثت",
  not_yet: "ليس بعد",
  learned: "تعلّمت",
  conveyed: "نقلت",
  bookmarks: "إشارات",
  objective: "المهمة",
  people: "الأشخاص",
  holding: "تحمل",
  player: "اللاعب",
  mock_fallback: "[محاكاة] لا يوجد رد مُعدّ لهذا الإدخال",
  server_error: "[خطأ في الاتصال بالخادم]",
  waiting: "...",
  mission_complete: "اكتملت المهمة",
};

const FR: StringTable = {
  mock_banner: "🧪 Mode démo — réponses préenregistrées",
  llm_banner: "🤖 Mode réel — Claude répond en direct",
  send: "Envoyer",
  input_placeholder: "Écrivez quelque chose...",
  empty_chat: (npc: string) => `[${npc} attend que vous disiez quelque chose...]`,
  spoken: "parlé",
  not_yet: "pas encore",
  learned: "Appris",
  conveyed: "Transmis",
  bookmarks: "Signets",
  objective: "Objectif",
  people: "Personnes",
  holding: "Porte",
  player: "Joueur",
  mock_fallback: "[simulé] aucune réponse prévue pour cette entrée",
  server_error: "[Erreur serveur]",
  waiting: "...",
  mission_complete: "Mission accomplie",
};

const TABLES: Record<string, StringTable> = {
  en: EN,
  he: HE,
  es: ES,
  ar: AR,
  fr: FR,
};

export function t(
  scene: SceneDefinition | SceneLanguage,
  key: UIKey,
  ...args: string[]
): string {
  const lang = "language" in scene ? scene.language : scene;
  const table = TABLES[lang.code] ?? EN;
  const v = table[key] ?? EN[key];
  return typeof v === "function" ? (v as (...a: string[]) => string)(...args) : v;
}

// Prefer the scene-language rendition of `name_local`; fall back to the
// English name, then the id. Keeps components succinct.
export function entityLabel(e: { name_local?: string; name_en?: string; id: string }): string {
  return e.name_local || e.name_en || e.id;
}
