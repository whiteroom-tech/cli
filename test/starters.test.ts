// The starter adapters on their own: how long they wait, and a model's broken tool call.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { PKG, testEnv } from "./stub.js";

type Reply = [status: number, body: unknown, headers?: Record<string, string>];

/** Runs one task with a starter; `answer` is the model's reply to call `n`. */
async function task(file: string, answer: (n: number) => Reply) {
  const calls: Array<{ at: number; body: any }> = [];
  const s = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c)).on("end", () => {
      calls.push({ at: Date.now(), body: JSON.parse(raw) });
      const [status, body, headers] = answer(calls.length);
      res.writeHead(status, headers).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const child = spawn(file.endsWith(".py") ? "python3" : process.execPath, [`starters/${file}`], { cwd: PKG, env: testEnv({ OPENAI_API_KEY: "placeholder-key" }) });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  child.stdin.write(JSON.stringify({ type: "task", task: "x", tools: [], headers: {}, model: "m", base_url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` }) + "\n");
  const code = await new Promise((r) => child.on("close", r));
  s.close();
  return { code, calls, lines: out.trim().split("\n").map((l) => JSON.parse(l)) };
}

const FINAL: Reply = [200, { choices: [{ message: { role: "assistant", content: "Done." } }] }];

describe("starter adapters", { concurrency: true }, () => {
  for (const file of ["wr-adapter.mjs", "wr_adapter.py"]) {
    for (const value of ["0", "-5", "nan", "Wed, 21 Oct 2026 07:28:00 GMT"]) {
      it(`${file}: Retry-After "${value}" waits a second, then tries again`, async () => {
        const r = await task(file, (n) => (n === 1 ? [503, { whiteroom: { reason: "whiteroom_handoff" } }, { "retry-after": value }] : FINAL));
        assert.equal(r.code, 0);
        assert.equal(r.calls.length, 2);
        assert.ok(r.calls[1].at - r.calls[0].at >= 950, `waited ${r.calls[1].at - r.calls[0].at} ms`);
      });
    }

    it(`${file}: broken tool arguments go back to the model as an error, not to the tool`, async () => {
      const call = { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "t", arguments: '{"id":' } }] };
      const r = await task(file, (n) => (n === 1 ? [200, { choices: [{ message: call }] }] : FINAL));
      assert.equal(r.code, 0);
      assert.deepEqual(r.lines, [{ type: "final", output: "Done." }]);
      const told = r.calls[1].body.messages.at(-1);
      assert.equal(told.tool_call_id, "c1");
      assert.match(told.content, /weren't valid JSON/);
    });
  }
});
