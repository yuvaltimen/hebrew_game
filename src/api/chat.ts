import type { ChatRequest, NPCActionResponse } from "../types";

export async function postChat(req: ChatRequest): Promise<NPCActionResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Chat API error ${res.status}: ${text}`);
  }
  return (await res.json()) as NPCActionResponse;
}
