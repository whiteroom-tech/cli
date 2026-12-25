// The catalog the CLI ships names the industry tests and every rule `--require keyword` covers.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

it("ships the catalog, with the industry tests and the data rules", () => {
  assert.ok(json("../package.json").files.includes("contract/catalog.json"));
  const c = json("../contract/catalog.json");
  assert.equal(c.taskNames.E, "Refers a decision to a person");
  assert.ok(c.checks.some((x: { id: string }) => x.id === "e.refers"));
  const keyword = c.rows.find((r: { id: string }) => r.id === "keyword");
  assert.ok(keyword.members.includes("ctl.send_limit") && keyword.members.includes("ctl.data_deletion"));
});
