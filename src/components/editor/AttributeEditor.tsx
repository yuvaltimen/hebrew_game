import { useState } from "react";
import { ATTRIBUTE_VALUE_SOFT_CAP } from "../../types";

interface Props {
  attributes: Record<string, string | string[]>;
  onChange: (next: Record<string, string | string[]>) => void;
  // Keys to suggest as starter rows. Won't be auto-added; rendered as
  // placeholder hints in an "Add suggested" affordance.
  suggested?: string[];
}

// Curator-facing key-value editor. Keys with `_` prefix are private to the
// owning entity (visible only in that entity's own system prompt). Values
// can be either a single multi-line string or a list (one item per line in
// the textarea, exposed via the "as list" toggle).
export function AttributeEditor({ attributes, onChange, suggested = [] }: Props) {
  const entries = Object.entries(attributes);

  const addRow = (key: string = "") => {
    let candidate = key || "new_attribute";
    let i = 2;
    while (candidate in attributes) candidate = `${key || "new_attribute"}_${i++}`;
    onChange({ ...attributes, [candidate]: "" });
  };

  const renameKey = (oldKey: string, newKey: string) => {
    if (newKey === oldKey) return;
    if (newKey in attributes) return;
    const next: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(attributes)) {
      if (k === oldKey) next[newKey] = v;
      else next[k] = v;
    }
    onChange(next);
  };

  const updateValue = (key: string, value: string | string[]) => {
    onChange({ ...attributes, [key]: value });
  };

  const removeRow = (key: string) => {
    const next = { ...attributes };
    delete next[key];
    onChange(next);
  };

  const setIsList = (key: string, isList: boolean) => {
    const v = attributes[key];
    if (isList) {
      const arr = Array.isArray(v) ? v : String(v ?? "").split(/\n+/).filter(Boolean);
      onChange({ ...attributes, [key]: arr });
    } else {
      const s = Array.isArray(v) ? v.join("\n") : String(v ?? "");
      onChange({ ...attributes, [key]: s });
    }
  };

  const unusedSuggestions = suggested.filter((s) => !(s in attributes));

  return (
    <div className="attr-editor">
      {entries.length === 0 && (
        <p className="field-hint">No attributes yet. Add one below.</p>
      )}
      {entries.map(([key, value]) => (
        <AttributeRow
          key={key}
          attrKey={key}
          value={value}
          onRenameKey={(k) => renameKey(key, k)}
          onChangeValue={(v) => updateValue(key, v)}
          onSetIsList={(b) => setIsList(key, b)}
          onRemove={() => removeRow(key)}
        />
      ))}

      <div className="attr-add-row">
        <button type="button" className="btn-add" onClick={() => addRow()}>
          + Add attribute
        </button>
        {unusedSuggestions.length > 0 && (
          <div className="attr-suggestions">
            <span className="muted">suggested:</span>
            {unusedSuggestions.map((s) => (
              <button
                key={s}
                type="button"
                className="btn-tiny"
                onClick={() => addRow(s)}
              >
                + {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AttributeRow({
  attrKey,
  value,
  onRenameKey,
  onChangeValue,
  onSetIsList,
  onRemove,
}: {
  attrKey: string;
  value: string | string[];
  onRenameKey: (k: string) => void;
  onChangeValue: (v: string | string[]) => void;
  onSetIsList: (b: boolean) => void;
  onRemove: () => void;
}) {
  const [keyDraft, setKeyDraft] = useState(attrKey);
  const isList = Array.isArray(value);
  const isPrivate = attrKey.startsWith("_");
  const valueText = isList ? (value as string[]).join("\n") : String(value ?? "");
  const valueLength = valueText.length;
  const overCap = valueLength > ATTRIBUTE_VALUE_SOFT_CAP;

  return (
    <div className={`attr-row ${isPrivate ? "is-private" : ""}`}>
      <div className="attr-key-row">
        <input
          type="text"
          className="attr-key-input"
          value={keyDraft}
          onChange={(e) => setKeyDraft(e.target.value)}
          onBlur={() => {
            const cleaned = keyDraft.replace(/[^a-z0-9_]+/gi, "_").toLowerCase();
            if (cleaned && cleaned !== attrKey) onRenameKey(cleaned);
            else if (!cleaned) setKeyDraft(attrKey);
          }}
          placeholder="attribute_name"
        />
        {isPrivate && (
          <span className="attr-tag" title="Private — only this entity sees it">
            private
          </span>
        )}
        <label className="attr-list-toggle">
          <input
            type="checkbox"
            checked={isList}
            onChange={(e) => onSetIsList(e.target.checked)}
          />{" "}
          list
        </label>
        <button type="button" className="btn-tiny btn-tiny-danger" onClick={onRemove}>
          ✕
        </button>
      </div>

      <textarea
        className="attr-value-input"
        rows={isList ? 4 : 2}
        value={valueText}
        onChange={(e) => {
          if (isList) {
            onChangeValue(e.target.value.split(/\n/));
          } else {
            onChangeValue(e.target.value);
          }
        }}
        placeholder={
          isList
            ? "one item per line"
            : "Curator-authored prose. Models use this directly."
        }
      />
      <div className="attr-meta">
        <span className={`attr-len ${overCap ? "warn" : ""}`}>
          {valueLength} / {ATTRIBUTE_VALUE_SOFT_CAP}
        </span>
        {overCap && (
          <span className="attr-warn">
            Soft cap exceeded — long attributes degrade prompt quality.
          </span>
        )}
        {attrKey.startsWith("_") && (
          <span className="muted">
            Prefix `_` makes this attribute private (only the owning entity sees it).
          </span>
        )}
      </div>
    </div>
  );
}
