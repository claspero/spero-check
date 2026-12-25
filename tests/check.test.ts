import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { checkAll, exampleFiles, parse } from "../src/check.ts";

const rules = { min: 10, max: 60, gap: 200, joints: true, frames: true, copies: true };
const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");
test("the machine check finds the five bad example files and no other file", async () => {
	const run = async (fs: File[]) => checkAll(await Promise.all(fs.map(async (f) => { const t = await f.text(); return { name: f.name, hash: sha256hex(t), rec: parse(f.name, t) }; })), rules);
	const r = await run(exampleFiles()); assert.deepEqual(r.flatMap((x, i) => x.issues.length ? [i + 1] : []), [4, 9, 13, 18, 22]);
	assert.match(r[8].issues.join(), /Time gap of 1200 ms/); assert.match(r[21].issues.join(), /Same file as example_11/);
	const csv = await exampleFiles()[0].text(), shaken = csv.split("\n").map((l, i) => i && l ? l.replace(/\d$/, "1") : l).join("\n");
	assert.match((await run([new File([csv], "a.csv"), new File([shaken], "b.csv")]))[1].issues.join(), /Near copy of a.csv/);
	const jsonl = Array.from({ length: 300 }, (_, i) => JSON.stringify({ timestamp: i / 20, frame_index: i, "observation.state": i === 9 ? [1, null] : [Math.sin(i), i] })).join("\n");
	assert.deepEqual((await run([new File([jsonl], "c.jsonl")]))[0].issues, ["Joint data is missing in 1 of 300 rows."]);
	const other = await run([new File(["x"], "v.mp4"), new File(["a,b\n1,2"], "d.csv")]); assert.equal(other[0].checked, false); assert.equal(other[1].issues.length, 1);
});
