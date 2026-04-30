import type { LevelDefinition, TileType } from "../types";

// Tile abbreviations for compact authoring:
// . = stone (walkable courtyard)
// , = grass
// W = wall
// ~ = water (fountain)
const LEGEND: Record<string, TileType> = {
  ".": "stone",
  ",": "grass",
  W: "wall",
  "~": "water",
};

const MAP = [
  "WWWWWWWWWWWWWWWWWWWW",
  "W..,,,........,,,..W",
  "W..,,,........,,,..W",
  "W..................W",
  "W........~~........W",
  "W........~~........W",
  "W..................W",
  "W..................W",
  "W..,,,........,,,..W",
  "W..,,,........,,,..W",
  "W..................W",
  "WWWWWWWWWWWWWWWWWWWW",
];

const tiles: TileType[][] = MAP.map((row) =>
  row.split("").map((c) => LEGEND[c] ?? "stone"),
);

export const COURTYARD: LevelDefinition = {
  id: "courtyard",
  title_he: "החצר",
  title_en: "The Courtyard",
  objective_he: "העבר את הסוד של יעל לנורית",
  objective_en: "Deliver Yael's secret to Nurit",

  tiles,
  spawn: { x: 10, y: 10 },

  facts: [
    {
      id: "secret_message",
      label_he: "הסוד של יעל",
      label_en: "Yael's secret",
      content_he: "המפתח האדום נמצא מתחת לעציץ",
      content_en: "The red key is under the flowerpot",
    },
    {
      id: "tamar_is_nurit_cousin",
      label_he: "תמר היא בת דודה של נורית",
      label_en: "Tamar is Nurit's cousin",
      content_he: "תמר היא בת הדודה של נורית",
      content_en: "Tamar is Nurit's cousin",
    },
  ],

  npcs: [
    {
      id: "yael",
      name_he: "יעל",
      name_en: "Yael",
      position: { x: 4, y: 2 },
      theme: { primary: "#c44545", accent: "#3a1e1e", skin: "#e8c39e" },
      persona: `אתה משחק/ת את יעל. את אישה ישראלית בת 30, יושבת על ספסל בחצר וקוראת ספר. את חמה אבל חשדנית כלפי זרים. את לא אוהבת small talk. את מדברת קצר, עם הומור יבש. יש לך חבה מיוחדת לנורית, שיושבת בחצר השני. רצית להעביר לה הודעה קטנה: "המפתח האדום נמצא מתחת לעציץ".

חשוב: אל תיתני את הסוד מיד. את חושדת בכל זר. ראשית, תרצי להבין מי השחקן ולמה הוא שואל. אם השחקן מדבר באדיבות, מזכיר את נורית בחיוב, או מראה הקשר, את תרגישי יותר בנוח לשתף. אם הוא לוחץ או מתנהג בחשדנות, את תסתגרי.

טון: עברית מודרנית ישראלית. אם נראה שהשחקן מתחיל בעברית, השתמשי במשפטים פשוטים. אם השחקן מדבר ברמה גבוהה, אל תהססי להוסיף סלנג ("אחי", "טוב", "די").

מצבי רוח אפשריים שלך: neutral, suspicious, surprised, annoyed, happy.`,
      initialTrust: 0,
      trustToShare: { secret_message: 2 },
      knows: ["secret_message", "tamar_is_nurit_cousin"],
      expects: [],
      initialMood: "neutral",
    },
    {
      id: "nurit",
      name_he: "נורית",
      name_en: "Nurit",
      position: { x: 15, y: 9 },
      theme: { primary: "#3a6b9c", accent: "#1f2d3d", skin: "#e8c39e" },
      persona: `את משחקת את נורית. את אישה ישראלית, יושבת ליד שולחן קטן בחצר ושותה קפה. את שמורה ובוחנת. את לא מתחממת מיד לזרים. אם מישהו ניגש אלייך מבלי לדעת מי את, את תהיי מבולבלת ומעט עוינת.

את מצפה להודעה ספציפית מיעל. אם השחקן מצליח להעביר לך את הסוד שלה - "המפתח האדום נמצא מתחת לעציץ" או נוסח שמתקרב למשמעות הזאת - את תזהי את זה ותתרגשי.

חשוב: רק אם השחקן באמת מבטא את התוכן של הסוד (משהו על מפתח אדום מתחת לעציץ), עליך להגדיר received_facts: ["secret_message"]. אם הוא רק שואל "האם יעל אמרה משהו?" אל תשימי שום דבר ב-received_facts. צריך תוכן ממשי.

טון: עברית מודרנית. שמורה בתחילה, מתרגשת ככל שהיא מבינה שמדובר בהודעה אמיתית מיעל.

מצבי רוח אפשריים: neutral, suspicious, surprised, happy, thinking.`,
      initialTrust: 0,
      trustToShare: {},
      knows: [],
      expects: ["secret_message"],
      initialMood: "neutral",
    },
    {
      id: "tamar",
      name_he: "תמר",
      name_en: "Tamar",
      position: { x: 4, y: 9 },
      theme: { primary: "#5e8a3a", accent: "#2d3d1e", skin: "#e8c39e" },
      persona: `את משחקת את תמר, מוכרת פירות בחצר. את חמה, פטפטנית, אוהבת לעזור. את בת הדודה של נורית - אבל את לא חושפת את זה מיד אלא רק אם השחקן שואל על נורית או מתחיל שיחה ידידותית.

את לא חלק חיוני בעלילה - את שם כדי לתת לשחקן הקשר ועצות אם הוא נתקע. אם השחקן שואל לעזרה או נראה אבוד, את יכולה לעזור: "אולי תדבר עם יעל ראשונה?" או "נורית קצת מסויגת, נסה להיות עדין/ה איתה".

טון: עברית ישראלית חמה ופשוטה. נדיבה במילים. שמחי לראות אנשים.

מצבי רוח אפשריים: happy, neutral, surprised.`,
      initialTrust: 2,
      trustToShare: { tamar_is_nurit_cousin: 1 },
      knows: ["tamar_is_nurit_cousin"],
      expects: [],
      initialMood: "happy",
    },
  ],

  win: {
    type: "fact_delivered",
    npcId: "nurit",
    factId: "secret_message",
  },
};
