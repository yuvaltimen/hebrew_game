import type { ChatRequest, NPCActionResponse } from "../types";
import { designerHeaders } from "./designer";

export async function postChat(
  req: ChatRequest,
): Promise<NPCActionResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // If the curator is authenticated as designer, the token rides along.
      // The server only consults it when req.mock is true.
      ...designerHeaders(),
    },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Chat API error ${res.status}: ${text}`);
  }
  return (await res.json()) as NPCActionResponse;
}
