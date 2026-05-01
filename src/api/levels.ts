import type { SceneDefinition } from "../types";

export async function listLevels(): Promise<SceneDefinition[]> {
  const res = await fetch("/api/levels");
  if (!res.ok) throw new Error(`list failed: ${res.status} ${await readErr(res)}`);
  const json = (await res.json()) as { levels: SceneDefinition[] };
  return json.levels;
}

export async function getLevel(id: string): Promise<SceneDefinition> {
  const res = await fetch(`/api/levels/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`get failed: ${res.status} ${await readErr(res)}`);
  return (await res.json()) as SceneDefinition;
}

// Pull the server's JSON `{ error: "..." }` body if present, falling back to
// raw text. Surfacing this in thrown errors makes prod debugging tractable.
async function readErr(res: Response): Promise<string> {
  try {
    const body = await res.clone().json();
    if (body && typeof body.error === "string") return body.error;
  } catch {
    /* fall through */
  }
  try {
    return await res.text();
  } catch {
    return "";
  }
}

export async function createLevel(level: SceneDefinition): Promise<void> {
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

export async function updateLevel(level: SceneDefinition): Promise<void> {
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
