// The fleet commands' requests to WhiteRoom: plain fetch, no dependencies.

import { LOOPBACK } from "./practice/preflight.js";

export interface ErrorBody {
  error?: unknown;
  [field: string]: unknown;
}

export class WhiteRoomError extends Error {
  constructor(readonly status: number, readonly body: ErrorBody, readonly retryAfter: string | null = null) {
    super(typeof body.error === "string" ? body.error : `Request failed (${status})`);
    this.name = "WhiteRoomError";
  }
}

const TIMEOUT_MS = 30_000;
const isObject = (v: unknown): v is ErrorBody => typeof v === "object" && v !== null && !Array.isArray(v);

/** Why the API key can't be sent to this address, or null: it needs https, except on this computer. */
export function serverUrlProblem(url: string): string | null {
  if (!URL.canParse(url)) return "The server URL isn't a valid address. Include https://.";
  const u = new URL(url);
  if (u.username || u.password) return "The server URL can't contain a username or password.";
  if (u.protocol === "https:" || (u.protocol === "http:" && LOOPBACK.has(u.hostname))) return null;
  return "The server URL must start with https:// (http:// works only on localhost).";
}

export class Client {
  private readonly baseUrl: string;

  constructor(baseUrl: string, private readonly apiKey?: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  health(): Promise<unknown> {
    return this.request("/health", { method: "GET" });
  }

  /** One management operation. Fields left undefined aren't sent. */
  action(action: string, fields: Record<string, unknown> = {}): Promise<unknown> {
    return this.request("/api/white-room", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(this.apiKey ? { "x-api-key": this.apiKey } : {}) },
      body: JSON.stringify({ action, ...fields }),
    });
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    // The API key goes to baseUrl only, never on to wherever a redirect points.
    const res = await fetch(`${this.baseUrl}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const retryAfter = res.headers.get("retry-after");
    if (res.status >= 300 && res.status < 400) {
      throw new WhiteRoomError(res.status, { error: "The server answered with a redirect. Set --url to the address it redirects to." });
    }
    // A gateway in between can answer with HTML or plain text: still a WhiteRoomError.
    const data: unknown = await res.json().catch(() => undefined);
    if (!res.ok) throw new WhiteRoomError(res.status, isObject(data) ? data : { error: `Request failed (${res.status})` }, retryAfter);
    if (data === undefined) throw new WhiteRoomError(res.status, { error: "The response wasn't JSON." });
    // A refused operation (an agent already registered, say) comes back as a 200 with an `error`: a failure too.
    if (isObject(data) && typeof data.error === "string" && data.success !== true) throw new WhiteRoomError(res.status, data);
    return data;
  }
}
