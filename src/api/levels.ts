import type { LevelDefinition } from "../types";

export async function listLevels(): Promise<LevelDefinition[]> {
  const res = await fetch("/api/levels");
  if (!res.ok) throw new Error(`list failed: ${res.status}`);
  const json = (await res.json()) as { levels: LevelDefinition[] };
  return json.levels;
}

export async function getLevel(id: string): Promise<LevelDefinition> {
  const res = await fetch(`/api/levels/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`get failed: ${res.status}`);
  return (await res.json()) as LevelDefinition;
}

export async function createLevel(level: LevelDefinition): Promise<void> {
  const res = await fetch("/api/levels", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(level),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`create failed: ${res.status} ${text}`);
  }
}

export async function updateLevel(level: LevelDefinition): Promise<void> {
  const res = await fetch(`/api/levels/${encodeURIComponent(level.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(level),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`save failed: ${res.status} ${text}`);
  }
}

export async function deleteLevel(id: string): Promise<void> {
  const res = await fetch(`/api/levels/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`delete failed: ${res.status}`);
}
