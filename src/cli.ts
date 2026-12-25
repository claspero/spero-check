#!/usr/bin/env node
import { openAsBlob } from "node:fs";
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { checkAll, MAX_TEXT, parse, summary, type Rules } from "./check.ts";

const HELP = `spero-check [--rules rules.json] <files or folders...>
  Run the machine check on CSV, TSV and JSONL recordings.

  --rules <file>  use the rules in this JSON file
  --json          print the report as JSON

Exit code 1: a check failed. Exit code 2: the command could not run.`;
/** The rules that the app fills in for a new brief. */
/** Rules that run only when the rules file has them. */
const EXTRA = ["still", "jump", "rate"] as const;
const RULES: Rules = { min: 10, max: 60, gap: 200, joints: true, frames: true, copies: true };
let failed = false;
const row = (ok: boolean, s: string) => { if (!ok) failed = true; console.log(`${ok ? "ok  " : "FAIL"}  ${s}`); };
/** A folder becomes the files in it, in name order. It does not open folders in the folder. */
const expand = async (p: string) => (await stat(p)).isDirectory() ? (await readdir(p, { withFileTypes: true })).filter((e) => e.isFile() && !e.name.startsWith(".")).map((e) => join(p, e.name)).sort() : [p];
async function check(paths: string[], file?: string, json?: boolean) {
  const rules = file ? { ...RULES, ...JSON.parse(await readFile(file, "utf8")) as Partial<Rules> } : RULES, unknown = Object.keys(rules).find((k) => !(k in RULES) && !EXTRA.some((x) => x === k));
  if (unknown) throw new Error(`The rules file has an unknown rule: ${unknown}.`);
  if (![rules.min, rules.max, rules.gap, ...EXTRA.map((k) => rules[k] ?? 0)].every(Number.isFinite) || ![rules.joints, rules.frames, rules.copies].every((x) => typeof x === "boolean")) throw new Error("In the rules file, min, max and gap are numbers. Joints, frames and copies are true or false.");
  const files = [];
  for (const p of (await Promise.all(paths.map(expand))).flat()) { const b = await openAsBlob(p); files.push({ name: basename(p), hash: createHash("sha256").update(new Uint8Array(await b.arrayBuffer())).digest("hex"), rec: b.size <= MAX_TEXT ? parse(p, /\.(csv|tsv|jsonl)$/i.test(p) ? await b.text() : "") : null }); }
  if (!files.length) throw new Error("There are no files to check.");
  const reports = checkAll(files, rules);
  if (json) { failed = reports.some((r) => r.issues.length); return console.log(JSON.stringify(reports, null, 2)); }
  for (const r of reports) {
    if (r.issues.length) row(false, `${r.name}: ${r.issues.join(" ")}`);
    else if (r.checked) row(true, `${r.name}, ${r.seconds.toFixed(1)} s, ${r.rate.toFixed(0)} Hz`);
    else console.log(`info  ${r.name}: this file has no machine check.`);
  }
  const s = summary(reports); console.log(`info  ${s.passed} passed, ${s.failed} failed, ${s.unchecked} without a check. Good data: ${(s.seconds / 60).toFixed(1)} minutes.`);
}

try {
  const { values: v, positionals: files } = parseArgs({ allowPositionals: true, options: { help: { type: "boolean", short: "h" }, rules: { type: "string" }, json: { type: "boolean" } } });
  if (v.help) console.log(HELP);
  else if (files.length) await check(files, v.rules, v.json);
  else throw new Error(`Add one file.\n\n${HELP}`);
  process.exitCode = failed ? 1 : 0;
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 2; }
