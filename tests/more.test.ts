import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { check, checkAll, exampleFiles, parse, summary, type Rules } from "../src/check.ts";

const rules: Rules = { min: 1, max: 60, gap: 200, joints: true, frames: false, copies: true };
const run = (...a: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...a], { encoding: "utf8" });
const folder = async (t: TestContext) => { const d = await mkdtemp(join(tmpdir(), "spero-")); t.after(() => rm(d, { recursive: true })); return d; };
/** 41 rows at 20 Hz. `f` gives the joint value at each row. */
const csv = (f: (i: number) => string | number, head = "timestamp,joint_1", sep = ",") => [head, ...Array.from({ length: 41 }, (_, i) => `${(i / 20).toFixed(2)}${sep}${f(i)}`)].join("\n");
const wave = (i: number) => Math.sin(i / 5).toFixed(4);

test("the JSON report has one entry for each file", async (t) => {
  const d = await folder(t), [a, , , b] = exampleFiles(); for (const f of [a, b]) await writeFile(join(d, f.name), await f.text());
  const r = run("--json", join(d, a.name), join(d, b.name)), j = JSON.parse(r.stdout);
  assert.equal(r.status, 1); assert.deepEqual(j.map((x: { issues: string[] }) => x.issues.length), [0, 1]); assert.equal(j[1].name, b.name);
});
test("a quoted CSV field can contain a comma", () => {
  const r = parse("a.csv", '"timestamp","joint, left","say ""hi"""\n"0.0","1","2"\n0.1,3,4')!;
  assert.deepEqual(r.rows, [[1, 2], [3, 4]]); assert.deepEqual(r.time, [0, 0.1]);
});
test("a TSV file gives the same result as a CSV file", () => {
  assert.deepEqual(parse("a.tsv", csv(wave, "timestamp\tjoint_1", "\t")), parse("a.csv", csv(wave)));
});
test("a folder is checked in name order", async (t) => {
  const d = await folder(t); await mkdir(join(d, "more")); await writeFile(join(d, ".hidden"), "x"); for (const f of exampleFiles().slice(0, 3).reverse()) await writeFile(join(d, f.name), await f.text());
  const r = run("--json", d); assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout).map((x: { name: string }) => x.name), ["example_01.csv", "example_02.csv", "example_03.csv"]);
  assert.equal(run(join(d, "more")).status, 2); assert.equal(run(join(d, "nothing")).status, 2);
});
test("a rules file can have only the rules that change", async (t) => {
  const d = await folder(t), f = join(d, "a.csv"), rule = async (v: unknown) => { const p = join(d, "r.json"); await writeFile(p, JSON.stringify(v)); return run("--rules", p, f); };
  await writeFile(f, csv(wave)); assert.match(run(f).stdout, /Too short/);
  assert.equal((await rule({ min: 1, frames: false })).status, 0);
  const x = await rule({ mim: 1 }); assert.equal(x.status, 2); assert.match(x.stderr, /unknown rule: mim/); assert.equal((await rule({ min: "1" })).status, 2);
});
test("the still rule finds a robot that stops", () => {
  const stop = parse("a.csv", csv((i) => wave(i < 10 || i > 30 ? i : 10)))!;
  assert.deepEqual(check("a", stop, { ...rules, still: 1 }).issues, []); assert.match(check("a", stop, { ...rules, still: 0.5 }).issues[0], /1\.0 s at 0\.5 s/);
  assert.deepEqual(check("a", stop, rules).issues, []); assert.deepEqual(check("a", parse("a.csv", csv(wave)), { ...rules, still: 0.1 }).issues, []);
});
test("the jump rule finds a value that a robot cannot reach", () => {
  const r = parse("a.csv", csv((i) => i === 20 ? 9 : wave(i)))!, lost = parse("a.csv", csv((i) => i === 20 ? "" : wave(i)))!;
  assert.match(check("a", r, { ...rules, jump: 1 }).issues[0], /jumps by 9\.\d+ at 1\.1 s/); assert.deepEqual(check("a", r, rules).issues, []);
  assert.deepEqual(check("a", lost, { ...rules, joints: false, jump: 1 }).issues, []);
});
test("the rate rule finds a recording with too few rows", () => {
  const r = parse("a.csv", csv(wave))!; assert.equal(Math.round(check("a", r, rules).rate), 20);
  assert.deepEqual(check("a", r, { ...rules, rate: 20 }).issues, []); assert.match(check("a", r, { ...rules, rate: 30 }).issues[0], /20\.0 rows.*30/);
});
test("the summary counts each file once", async () => {
  const files = await Promise.all(exampleFiles().map(async (f, i) => ({ name: f.name, hash: i === 21 ? "10" : String(i), rec: parse(f.name, await f.text()) })));
  const s = summary(checkAll([...files, { name: "a.mp4", hash: "v", rec: null }], { ...rules, min: 10, frames: true }));
  assert.deepEqual([s.files, s.passed, s.failed, s.unchecked], [26, 20, 5, 1]); assert.ok(s.seconds > 200);
});
test("a damaged JSON line has a clear message", () => {
  const good = Array.from({ length: 30 }, (_, i) => JSON.stringify({ timestamp: i / 10, joint: [i, i * 2] })), read = (l: string[]) => check("a", parse("a.jsonl", l.join("\n")), rules).issues;
  assert.deepEqual(read(good), []); assert.deepEqual(read(good.with(9, good[9].slice(0, 8))), ["1 line is not valid JSON."]); assert.deepEqual(read(["null", "{", ...good]), ["2 lines are not valid JSON."]);
});
