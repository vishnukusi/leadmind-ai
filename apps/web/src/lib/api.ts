const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const method = (options.method || "GET").toUpperCase();
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  // HttpOnly auth cookies are sent automatically via credentials: "include".
  // Double-submit CSRF header protects all state-changing cookie-authenticated requests.
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && !headers.has("X-CSRF-Token")) {
    const csrf = getCookieValue("leadmind_csrf_token");
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    let code: string | undefined;
    try {
      const errBody = await resp.json();
      if (typeof errBody?.detail === "string") {
        message = errBody.detail;
      } else if (errBody?.detail?.message) {
        message = errBody.detail.message;
        code = errBody.detail.code;
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        message = errBody.detail[0].msg;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, resp.status, code);
  }

  if (resp.status === 204) return undefined as T;
  return resp.json() as Promise<T>;
}

export { API_BASE };
