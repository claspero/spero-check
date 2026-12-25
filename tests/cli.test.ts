import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exampleFiles } from "../src/check.ts";

const run = (...a: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...a], { encoding: "utf8" });
test("the check command marks the five bad example files", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "spero-")); t.after(() => rm(dir, { recursive: true }));
  const paths = await Promise.all(exampleFiles().map(async (f) => { const p = join(dir, f.name); await writeFile(p, await f.text()); return p; }));
  const all = run(...paths); assert.equal(all.status, 1);
  assert.deepEqual([...all.stdout.matchAll(/^FAIL  example_(\d+)/gm)].map((m) => Number(m[1])), [4, 9, 13, 18, 22]);
  assert.equal(run(paths[0]).status, 0);
  const rules = join(dir, "rules.json"); await writeFile(rules, JSON.stringify({ min: "1" })); assert.equal(run("--rules", rules, paths[0]).status, 2);
  assert.equal(run().status, 2); assert.equal(run("nothing.csv").status, 2); assert.equal(run("--help").status, 0);
});
