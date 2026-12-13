import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SceneDefinition, SceneRuntimeState } from "../types";
import { NPCPortrait } from "./NPCPortrait";
import { npcs as listNPCs } from "../engine/GameEngine";
import { dirOf, oppositeDir, t } from "../i18n";

interface Props {
  level: SceneDefinition;
  state: SceneRuntimeState;
  npcId: string;
  loading: boolean;
  onSend: (msg: string) => void;
  onClose: () => void;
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
  const npc = listNPCs(level).find((n) => n.id === npcId);
  const npcState = state.npcs[npcId];
  const history = state.chats[npcId] ?? [];

  const [input, setInput] = useState("");
  const [showTranslation, setShowTranslation] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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

  const dir = dirOf(level);
  const glossDir = oppositeDir(level);

  return (
    <div className="chat-overlay" onClick={onClose}>
      <div
        className={`chat-panel ${mockMode ? "chat-panel-mock" : "chat-panel-llm"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`chat-mode-banner ${mockMode ? "is-mock" : "is-llm"}`}
          dir={dir}
        >
          {mockMode ? t(level, "mock_banner") : t(level, "llm_banner")}
        </div>
        <div className="chat-header">
          <div className="chat-portrait">
            <NPCPortrait npc={npc} mood={npcState.mood} speaking={loading} />
          </div>
          <div className="chat-meta">
            <h2 dir={dir}>{npc.name_local}</h2>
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
            <div className="chat-empty" dir={dir}>
              {t(level, "empty_chat", npc.name_local)}
            </div>
          )}
          {history.map((msg, i) => (
            <div key={i} className={`msg msg-${msg.role}`} dir={dir}>
              <div className="msg-text">{msg.text}</div>
              {showTranslation && msg.translation && (
                <div className="msg-translation" dir={glossDir}>
                  {msg.translation}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="msg msg-npc msg-loading" dir={dir}>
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
            placeholder={t(level, "input_placeholder")}
            dir={dir}
            disabled={loading}
          />
          <button type="submit" disabled={loading || !input.trim()}>
            {t(level, "send")}
          </button>
        </form>
        <div className="chat-hint">ESC to leave</div>
      </div>
    </div>
  );
}
