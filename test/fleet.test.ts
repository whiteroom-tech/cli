// The fleet commands: what each one sends, and how failures read.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import { cli, testEnv } from "./stub.js";

let close = () => {};
afterEach(() => close());

type Got = { method?: string; path?: string; key?: unknown; body: unknown };
async function server(status: number, reply: string, headers: Record<string, string> = {}) {
  const got: Got[] = [];
  const s = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c)).on("end", () => {
      got.push({ method: req.method, path: req.url, key: req.headers["x-api-key"], body: raw ? JSON.parse(raw) : null });
      res.writeHead(status, headers).end(reply);
    });
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  close = () => void s.close();
  return { got, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}
const run = (url: string, ...args: string[]) => cli([...args, "--url", url, "--key", "placeholder-key"], { env: testEnv() });

describe("fleet commands", () => {
  for (const [args, body] of [
    [["register", "a1", "--fleet", "f1", "--role", "worker"], { action: "register_agent", agent_id: "a1", fleet_id: "f1", agent_role: "worker" }],
    [["task", "a1", "filing", "--minutes", "5", "--tokens", "90"], { action: "complete_task", agent_id: "a1", task_name: "filing", minutes_spent: 5, tokens_used: 90 }],
    [["report", "--fleet", "f1"], { action: "fleet_report", fleet_id: "f1" }],
    [["fleets"], { action: "list_fleets" }],
    [["login", "wr_placeholder"], { action: "token_login", fleet_token: "wr_placeholder" }],
  ] as const) {
    it(`${args[0]}: one request, with the key, and prints the reply`, async () => {
      const s = await server(200, '{"success":true}');
      const r = await run(s.url, ...args);
      assert.equal(r.code, 0, r.stderr);
      assert.deepEqual(JSON.parse(r.stdout), { success: true });
      assert.deepEqual(s.got, [{ method: "POST", path: "/api/white-room", key: "placeholder-key", body }]);
    });
  }

  for (const [name, status, reply, headers, message] of [
    ["an error in a 200", 200, '{"error":"Agent already registered."}', {}, /^Error 200: Agent already registered\.$/m],
    ["an HTML 502", 502, "<html>", {}, /^Error 502: Request failed \(502\)$/m],
    ["a 200 that isn't JSON", 200, "ok", {}, /The response wasn't JSON/],
    ["a redirect, never followed", 302, "", { location: "http://127.0.0.1:1/" }, /answered with a redirect/],
  ] as const) {
    it(`${name}: exits 1 and says why`, async () => {
      const s = await server(status, reply, headers);
      const r = await run(s.url, "fleets");
      assert.equal(r.code, 1);
      assert.match(r.stderr, message);
      assert.equal(s.got.length, 1);
    });
  }

  it("commands that were removed are unknown and send nothing", async () => {
    const s = await server(200, "{}");
    const r = await run(s.url, "pair", "a1", "a2");
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Unknown command: pair/);
    assert.equal(s.got.length, 0);
  });
});
