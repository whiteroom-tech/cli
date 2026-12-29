// The fleet commands: what each one sends, and how failures read.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import { serverUrlProblem } from "../src/client.js";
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

  for (const [args, message] of [
    [["report", "--fleet"], /--fleet/],
    [["report", "--fleet", "--role", "x"], /--fleet/],
    [["report", "--flet", "f1"], /--flet/],
    [["task", "a1", "filing", "--minutes", "abc"], /--minutes needs a number, 0 or more\./],
    [["task", "a1", "filing", "--tokens", ""], /--tokens needs a number, 0 or more\./],
  ] as const) {
    it(`${args.join(" ")}: exits 1, says why and sends nothing`, async () => {
      const s = await server(200, "{}");
      // The address and key come first, so the arguments end as typed.
      const r = await cli(["--url", s.url, "--key", "placeholder-key", ...args], { env: testEnv() });
      assert.equal(r.code, 1);
      assert.match(r.stderr, message);
      assert.equal(s.got.length, 0);
    });
  }

  it("--help and -h show the help and send nothing; --version and -v show the version", async () => {
    const s = await server(200, "{}");
    for (const args of [["health", "--help"], ["-h"], ["gateway-key", "-h"]]) {
      const r = await cli(args, { env: testEnv({ WHITEROOM_URL: s.url }) });
      assert.equal(r.code, 0, r.stderr);
      assert.match(r.stdout, /Usage:/);
    }
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    for (const flag of ["--version", "-v"]) assert.equal((await cli([flag], { env: testEnv() })).stdout, `${version}\n`);
    assert.equal(s.got.length, 0);
  });

  it("the key goes only to https, or http on this computer", async () => {
    for (const ok of ["https://proxy.whiteroom.tech", "https://whiteroom.example.com/base", "http://localhost:3000", "http://127.0.0.1:1", "http://[::1]:1"]) assert.equal(serverUrlProblem(ok), null, ok);
    for (const bad of ["http://proxy.whiteroom.tech", "https://user:pw@proxy.whiteroom.tech", "proxy.whiteroom.tech", "ftp://localhost", ""]) assert.ok(serverUrlProblem(bad), bad);
    const r = await run("http://proxy.whiteroom.invalid", "fleets");
    assert.equal(r.code, 1);
    assert.match(r.stderr, /must start with https:\/\//);
  });

  it("a reply's terminal control characters never reach the terminal, and the JSON keeps its value", async () => {
    const bad = "a\u001b]0;x\u0007\u009b2J\u202eb";
    let s = await server(400, JSON.stringify({ error: bad }));
    const failed = await run(s.url, "fleets");
    assert.match(failed.stderr, /^Error 400: a\]0;x2Jb$/m);
    close();
    s = await server(200, JSON.stringify({ name: bad }));
    const r = await run(s.url, "fleets");
    assert.doesNotMatch(r.stdout, /[\u001b\u0007\u009b\u202e]/);
    assert.deepEqual(JSON.parse(r.stdout), { name: bad });
  });
});
