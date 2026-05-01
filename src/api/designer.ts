// Designer-mode auth: the curator pastes their DESIGNER_TOKEN once; we cache
// it in localStorage and inject it as X-Designer-Token on requests that need it.
// Students never have the token, so the toggle and the mock-mode pathway
// remain inaccessible to them.

const STORAGE_KEY = "designerToken";

export function getStoredDesignerToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function isDesigner(): boolean {
  return getStoredDesignerToken() !== null;
}

export function clearDesignerToken(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

// Validates the token with the server. On success, stores it locally.
export async function authenticateDesigner(token: string): Promise<boolean> {
  const res = await fetch("/api/designer/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {
    /* ignore — auth still succeeded for this session */
  }
  return true;
}

// Use this on any fetch that may need designer auth.
export function designerHeaders(): HeadersInit {
  const token = getStoredDesignerToken();
  return token ? { "X-Designer-Token": token } : {};
}
