import { useState } from "react";
import {
  ARCHETYPES,
  DISPOSITIONS,
  THEME_PRESETS,
  type Fact,
  type MockResponse,
  type NPCArchetype,
  type NPCDefinition,
  type NPCDisposition,
} from "../../types";
import { isDesigner } from "../../api/designer";
import { MockResponseList } from "./MockResponseList";

interface Props {
  npcs: NPCDefinition[];
  facts: Fact[];
  onChange: (next: NPCDefinition[]) => void;
  onPlace: (npcId: string) => void;
  activePlacementId: string | null;
}

export function NPCList({
  npcs,
  facts,
  onChange,
  onPlace,
  activePlacementId,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const addNPC = () => {
    const existingIds = new Set(npcs.map((n) => n.id));
    let id = "npc";
    let n = 2;
    while (existingIds.has(id)) {
      id = `npc${n++}`;
    }
    const themeIdx = npcs.length % THEME_PRESETS.length;
    const fresh: NPCDefinition = {
      id,
      name_he: "",
      name_en: "New NPC",
      position: { x: 5, y: 5 },
      theme: THEME_PRESETS[themeIdx].theme,
      archetype: "bystander",
      disposition: "warm",
      flavor: "",
      initialTrust: 0,
      knows: [],
      expects: [],
      initialMood: "neutral",
    };
    onChange([...npcs, fresh]);
    setExpandedId(id);
  };

  const updateNPC = (id: string, patch: Partial<NPCDefinition>) => {
    onChange(npcs.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const deleteNPC = (id: string) => {
    if (!confirm(`Delete NPC "${id}"?`)) return;
    onChange(npcs.filter((n) => n.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  return (
    <div className="npc-list">
      {npcs.map((npc) => (
        <NPCRow
          key={npc.id}
          npc={npc}
          facts={facts}
          expanded={expandedId === npc.id}
          placing={activePlacementId === npc.id}
          onToggle={() =>
            setExpandedId((curr) => (curr === npc.id ? null : npc.id))
          }
          onPlace={() => onPlace(npc.id)}
          onDelete={() => deleteNPC(npc.id)}
          onUpdate={(patch) => updateNPC(npc.id, patch)}
        />
      ))}
      <button type="button" className="btn-add" onClick={addNPC}>
        + Add NPC
      </button>
    </div>
  );
}

function NPCRow({
  npc,
  facts,
  expanded,
  placing,
  onToggle,
  onPlace,
  onDelete,
  onUpdate,
}: {
  npc: NPCDefinition;
  facts: Fact[];
  expanded: boolean;
  placing: boolean;
  onToggle: () => void;
  onPlace: () => void;
  onDelete: () => void;
  onUpdate: (patch: Partial<NPCDefinition>) => void;
}) {
  return (
    <div className={`npc-row ${expanded ? "expanded" : ""}`}>
      <header className="npc-row-header" onClick={onToggle}>
        <span
          className="npc-row-swatch"
          style={{ background: npc.theme.primary }}
        />
        <span className="npc-row-name" dir="rtl">
          {npc.name_he || "—"}
        </span>
        <span className="npc-row-meta">
          {npc.archetype} · ({npc.position.x}, {npc.position.y})
        </span>
        <span className="npc-row-toggle">{expanded ? "▾" : "▸"}</span>
      </header>

      {expanded && (
        <div className="npc-row-body">
          <Field label="Hebrew name">
            <input
              type="text"
              dir="rtl"
              value={npc.name_he}
              onChange={(e) => onUpdate({ name_he: e.target.value })}
            />
          </Field>
          <Field label="English name">
            <input
              type="text"
              value={npc.name_en}
              onChange={(e) => onUpdate({ name_en: e.target.value })}
            />
          </Field>

          <Field label="Archetype">
            <select
              value={npc.archetype}
              onChange={(e) =>
                onUpdate({ archetype: e.target.value as NPCArchetype })
              }
            >
              {ARCHETYPES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <p className="field-hint">{archetypeHint(npc.archetype)}</p>
          </Field>

          <Field label="Disposition">
            <select
              value={npc.disposition}
              onChange={(e) =>
                onUpdate({ disposition: e.target.value as NPCDisposition })
              }
            >
              {DISPOSITIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Theme">
            <div className="theme-swatches">
              {THEME_PRESETS.map((preset) => {
                const active = preset.theme.primary === npc.theme.primary;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    className={`theme-swatch ${active ? "active" : ""}`}
                    style={{ background: preset.theme.primary }}
                    onClick={() => onUpdate({ theme: preset.theme })}
                    title={preset.name}
                  />
                );
              })}
            </div>
          </Field>

          <Field label="Position">
            <button
              type="button"
              className={`btn-secondary ${placing ? "active" : ""}`}
              onClick={onPlace}
            >
              {placing
                ? "Click the map…"
                : `Move (currently ${npc.position.x}, ${npc.position.y})`}
            </button>
          </Field>

          <Field label="Knows (facts NPC may share)">
            <FactCheckboxes
              factIds={facts.map((f) => f.id)}
              selected={npc.knows}
              onChange={(knows) => onUpdate({ knows })}
              empty="No facts defined yet."
            />
          </Field>

          <Field label="Expects (facts NPC waits to receive)">
            <FactCheckboxes
              factIds={facts.map((f) => f.id)}
              selected={npc.expects}
              onChange={(expects) => onUpdate({ expects })}
              empty="No facts defined yet."
            />
          </Field>

          <Field label="Flavor (optional)">
            <textarea
              rows={3}
              value={npc.flavor ?? ""}
              onChange={(e) => onUpdate({ flavor: e.target.value })}
              placeholder="A sentence or two of extra character notes — what they're doing, mannerisms, history. Most NPCs work without this."
            />
          </Field>

          {isDesigner() && (
            <DesignerMocksSection
              npc={npc}
              facts={facts}
              onChange={(mockResponses) => onUpdate({ mockResponses })}
            />
          )}

          <div className="npc-row-actions">
            <button type="button" className="btn-ghost" onClick={onDelete}>
              Delete NPC
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DesignerMocksSection({
  npc,
  facts,
  onChange,
}: {
  npc: NPCDefinition;
  facts: Fact[];
  onChange: (mocks: MockResponse[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const count = npc.mockResponses?.length ?? 0;
  return (
    <div className="mocks-section">
      <button
        type="button"
        className="mocks-section-toggle"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="mocks-section-icon">🧪</span>
        <span className="mocks-section-title">Mock responses</span>
        <span className="mocks-section-count">{count}</span>
        <span className="mocks-section-chevron">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <div className="mocks-section-body">
          <p className="field-hint">
            Designer-only. Use these to test level flow without real LLM calls.
            Toggle &ldquo;Mock&rdquo; in Play mode and the engine returns these
            canned responses based on keywords in the player&rsquo;s message.
          </p>
          <MockResponseList npc={npc} facts={facts} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

function FactCheckboxes({
  factIds,
  selected,
  onChange,
  empty,
}: {
  factIds: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  empty: string;
}) {
  if (factIds.length === 0) {
    return <p className="field-hint">{empty}</p>;
  }
  const toggle = (id: string) => {
    onChange(
      selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id],
    );
  };
  return (
    <div className="fact-checkboxes">
      {factIds.map((id) => (
        <label key={id} className="fact-checkbox">
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={() => toggle(id)}
          />
          <span>{id}</span>
        </label>
      ))}
    </div>
  );
}

function archetypeHint(a: NPCArchetype): string {
  switch (a) {
    case "secret_holder":
      return "Has info the player needs. Reluctant to share, drops hints.";
    case "secret_recipient":
      return "Waiting for the player to bring info from someone else.";
    case "helper":
      return "Friendly guide. Shares hints freely. Not the puzzle.";
    case "bystander":
      return "Off-quest flavor. Casual chitchat.";
  }
}
