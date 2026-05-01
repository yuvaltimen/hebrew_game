import { useEffect, useRef, useState, type FormEvent } from "react";
import type { GameRuntimeState, LevelDefinition } from "../types";
import { NPCPortrait } from "./NPCPortrait";

interface Props {
  level: LevelDefinition;
  state: GameRuntimeState;
  npcId: string;
  loading: boolean;
  onSend: (msg: string) => void;
  onClose: () => void;
  // True when the curator has Mock-mode toggled. Replies come from canned
  // level data, not the LLM. Visually flagged in the panel so the curator
  // never confuses the two.
  mockMode?: boolean;
}

export function ChatPanel({
  level,
  state,
  npcId,
  loading,
  onSend,
  onClose,
  mockMode,
}: Props) {
  const npc = level.npcs.find((n) => n.id === npcId);
  const npcState = state.npcs[npcId];
  const history = state.chats[npcId] ?? [];

  const [input, setInput] = useState("");
  const [showTranslation, setShowTranslation] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Focus input when panel opens.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Auto-scroll to bottom on new messages.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history.length, loading]);

  if (!npc || !npcState) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    onSend(trimmed);
    setInput("");
  };

  return (
    <div className="chat-overlay" onClick={onClose}>
      <div
        className={`chat-panel ${mockMode ? "chat-panel-mock" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        {mockMode && (
          <div className="chat-mock-banner">
            🧪 Mock mode — responses come from level data, no LLM call
          </div>
        )}
        <div className="chat-header">
          <div className="chat-portrait">
            <NPCPortrait npc={npc} mood={npcState.mood} speaking={loading} />
          </div>
          <div className="chat-meta">
            <h2 dir="rtl">{npc.name_he}</h2>
            <p className="chat-name-en">{npc.name_en}</p>
            <button
              type="button"
              className="translate-toggle"
              onClick={() => setShowTranslation((v) => !v)}
            >
              {showTranslation ? "Hide translation" : "Show translation"}
            </button>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="chat-history" ref={scrollRef}>
          {history.length === 0 && (
            <div className="chat-empty" dir="rtl">
              [{npc.name_he} מחכה שתגיד משהו...]
            </div>
          )}
          {history.map((msg, i) => (
            <div
              key={i}
              className={`msg msg-${msg.role}`}
              dir={msg.role === "player" ? "rtl" : "rtl"}
            >
              <div className="msg-text">{msg.text}</div>
              {showTranslation && msg.translation && (
                <div className="msg-translation" dir="ltr">
                  {msg.translation}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="msg msg-npc msg-loading" dir="rtl">
              <div className="dots">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          )}
        </div>

        <form className="chat-input" onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="כתוב משהו..."
            dir="rtl"
            disabled={loading}
          />
          <button type="submit" disabled={loading || !input.trim()}>
            שלח
          </button>
        </form>
        <div className="chat-hint">ESC to leave</div>
      </div>
    </div>
  );
}
