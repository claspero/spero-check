export type Rules = { min: number; max: number; gap: number; joints: boolean; frames: boolean; copies: boolean; still?: number; jump?: number; rate?: number };
export type Recording = { seconds: number; rows: number[][]; time: number[]; frames: number[] | null; missing: number; damaged?: number };
export type Report = { name: string; checked: boolean; seconds: number; rows: number; rate: number; issues: string[] };
const TIME = /^(t|time|timestamp)(_s|_ms)?$/i, FRAME = /^frame(_index)?$/i, SKIP = /^(index|episode_index|task_index|task|episode)$/i;
export const MAX_TEXT = 64 * 1024 * 1024;

/** CSV or TSV with a header row, or JSON Lines. Null: this file type has no machine check. */
export function parse(name: string, body: string): Recording | null {
	const ext = name.toLowerCase().split(".").pop();
	let head: string[] = [], table: unknown[][] = [], damaged = 0;
	const sep = ext === "tsv" ? "\t" : ",", lines = ext === "csv" || ext === "tsv" || ext === "jsonl" ? body.split(/\r?\n/).filter((l) => l.trim()) : [];
	if (ext === "csv" || ext === "tsv") { const [top = "", ...rest] = lines; head = split(top.replace(/^\uFEFF/, ""), sep).map((h) => h.trim()); table = rest.map((l) => split(l, sep)); }
	else if (ext === "jsonl") {
		const rows = lines.map((l) => { try { const v: unknown = JSON.parse(l); if (v && typeof v === "object") return v as Record<string, unknown>; } catch { /* counted below */ } damaged++; return {}; });
		const first = rows[0] ?? {}; // arrays such as observation.state become one column for each joint
		const cols = Object.entries(first).flatMap(([k, v]): [string, number][] => Array.isArray(v) ? v.map((_, i) => [k, i]) : [[k, -1]]);
		head = cols.map(([k, i]) => i < 0 ? k : `${k}.${i}`);
		table = rows.map((r) => cols.map(([k, i]) => i < 0 ? r?.[k] : (r?.[k] as unknown[] | undefined)?.[i]));
	} else return null;
	const num = (v: unknown) => typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
	const t = head.findIndex((h) => TIME.test(h)), f = head.findIndex((h) => FRAME.test(h));
	if (t < 0) return { seconds: 0, rows: [], time: [], frames: null, missing: 0, damaged };
	const joints = head.flatMap((h, i) => i === t || i === f || SKIP.test(h) ? [] : [i]), scale = /_ms$/i.test(head[t]) ? 1000 : 1;
	const time = table.map((r) => num(r[t]) / scale), rows = table.map((r) => joints.map((i) => num(r[i])));
	return { seconds: time.length ? time[time.length - 1] - time[0] : 0, rows, time, frames: f < 0 ? null : table.map((r) => num(r[f])), missing: joints.length ? rows.filter((r) => r.some((x) => !Number.isFinite(x))).length : rows.length, damaged };
}
export function check(name: string, r: Recording | null, rules: Rules): Report {
	if (!r) return { name, checked: false, seconds: 0, rows: 0, rate: 0, issues: [] };
	const issues: string[] = [], out = { name, checked: true, seconds: r.seconds, rows: r.rows.length, rate: r.seconds > 0 ? (r.rows.length - 1) / r.seconds : 0, issues };
	if (r.damaged) { issues.push(`${r.damaged} ${r.damaged === 1 ? "line is" : "lines are"} not valid JSON.`); return out; }
	if (r.rows.length < 2) { issues.push("There is no time column with two or more rows."); return out; }
	if (!r.time.every(Number.isFinite)) { issues.push("A time value is missing."); return out; }
	if (r.seconds < rules.min) issues.push(`Too short: ${r.seconds.toFixed(1)} s. The minimum is ${rules.min} s.`);
	if (r.seconds > rules.max) issues.push(`Too long: ${r.seconds.toFixed(1)} s. The maximum is ${rules.max} s.`);
	let gap = 0, at = 0, back = false;
	for (let i = 1; i < r.time.length; i++) { const d = r.time[i] - r.time[i - 1]; if (d <= 0) back = true; if (d > gap) { gap = d; at = r.time[i - 1] - r.time[0]; } }
	if (back) issues.push("The time does not increase in every row.");
	if (gap * 1000 > rules.gap + 1e-6) issues.push(`Time gap of ${Math.round(gap * 1000)} ms at ${at.toFixed(1)} s. The limit is ${rules.gap} ms.`);
	if (rules.rate !== undefined && out.rate < rules.rate - 1e-6) issues.push(`Only ${out.rate.toFixed(1)} rows for each second. The minimum is ${rules.rate}.`);
	if (rules.still !== undefined) {
		let start = 0, long = 0, from = 0;
		for (let i = 1; i < r.rows.length; i++) { if (r.rows[i].some((x, j) => x !== r.rows[i - 1][j])) start = i; if (r.time[i] - r.time[start] > long) { long = r.time[i] - r.time[start]; from = r.time[start] - r.time[0]; } }
		if (long > rules.still + 1e-9) issues.push(`No joint moves for ${long.toFixed(1)} s at ${from.toFixed(1)} s. The limit is ${rules.still} s.`);
	}
	if (rules.jump !== undefined) {
		let most = 0, at = 0; // a missing value is NaN and cannot be the largest step
		for (let i = 1; i < r.rows.length; i++) r.rows[i].forEach((x, j) => { const d = Math.abs(x - r.rows[i - 1][j]); if (d > most) { most = d; at = r.time[i] - r.time[0]; } });
		if (most > rules.jump) issues.push(`A joint value jumps by ${Number(most.toPrecision(3))} at ${at.toFixed(1)} s. The limit is ${rules.jump}.`);
	}
	if (rules.joints && r.missing) issues.push(`Joint data is missing in ${r.missing} of ${r.rows.length} rows.`);
	if (rules.frames) {
		if (!r.frames) issues.push("There is no frame number column.");
		else { let lost = 0; for (let i = 1; i < r.frames.length; i++) { const d = r.frames[i] - r.frames[i - 1]; if (d !== 1) lost += d > 1 ? d - 1 : 1; } if (lost) issues.push(`${lost} camera frame numbers are missing.`); }
	}
	return out;
}
const POINTS = 32;
/** 32 evenly spaced rows. Two recordings of a real task do not agree at each point. */
export const trace = (r: Recording) => r.rows.length < 2 ? [] : Array.from({ length: POINTS }, (_, i) => r.rows[Math.round((i / (POINTS - 1)) * (r.rows.length - 1))]);
export function nearCopy(a: number[][], b: number[][]) {
	if (!a.length || !a[0].length || a.length !== b.length || a[0].length !== b[0].length) return false;
	let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
	a.forEach((r, i) => r.forEach((x, j) => { const y = b[i][j]; if (!Number.isFinite(x) || !Number.isFinite(y)) return; lo = Math.min(lo, x); hi = Math.max(hi, x); sum += (x - y) ** 2; n++; }));
	return n > a.length / 2 && hi > lo && Math.sqrt(sum / n) < (hi - lo) * 0.005;
}
/** Runs every machine rule. The same files and rules always give the same report. */
export function checkAll(files: { name: string; hash: string; rec: Recording | null }[], rules: Rules): Report[] {
	const traces = files.map((f) => f.rec ? trace(f.rec) : []);
	return files.map((f, i) => {
		const r = check(f.name, f.rec, rules);
		if (rules.copies) {
			const same = files.findIndex((o, j) => j < i && o.hash === f.hash);
			const near = same < 0 ? files.findIndex((_, j) => j < i && nearCopy(traces[j], traces[i])) : -1;
			if (same >= 0) r.issues.push(`Same file as ${files[same].name}.`); else if (near >= 0) r.issues.push(`Near copy of ${files[near].name}.`);
		}
		return r;
	});
}
/** 25 example recordings. Files 4, 9, 13, 18 and 22 break one rule each. */
export function exampleFiles(): File[] {
	let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bodies: string[] = [];
	return Array.from({ length: 25 }, (_, n) => {
		const k = n + 1, hz = 20, secs = k === 4 ? 4 : 14 + Math.floor(rnd() * 16), j = Array.from({ length: 6 }, () => [rnd() * 6.28, 0.2 + rnd() * 0.5, 0.4 + rnd()]);
		const lines = ["timestamp,frame_index,joint_1,joint_2,joint_3,joint_4,joint_5,joint_6"];
		for (let i = 0; i <= secs * hz; i++) {
			if (k === 9 && i > 100 && i < 124) continue; // time gap and lost frames
			const v = j.map(([p, w, a]) => (a * Math.sin(p + (w * i) / hz)).toFixed(4)); if (k === 13 && i > 60 && i < 90) v[3] = "";
			lines.push([(i / hz).toFixed(3), k === 18 && i > 200 ? i + 6 : i, ...v].join(","));
		}
		bodies.push(k === 22 ? bodies[10] : lines.join("\n") + "\n");
		return new File([bodies[n]], `example_${String(k).padStart(2, "0")}.csv`, { type: "text/csv" });
	});
}
/** Splits one CSV line. A quoted field can contain the separator, and "" is one quote. */
function split(line: string, sep: string): string[] {
	if (!line.includes('"')) return line.split(sep);
	const out: string[] = []; let cur = "", quoted = false;
	for (let i = 0; i < line.length; i++) {
		const c = line[i];
		if (c === '"') { if (quoted && line[i + 1] === '"') { cur += c; i++; } else quoted = !quoted; }
		else if (c === sep && !quoted) { out.push(cur); cur = ""; } else cur += c;
	}
	return [...out, cur];
}
/** Totals for one batch. `seconds` counts only the files that passed. */
export const summary = (reports: Report[]) => ({
	files: reports.length, passed: reports.filter((r) => r.checked && !r.issues.length).length, failed: reports.filter((r) => r.issues.length).length,
	unchecked: reports.filter((r) => !r.checked && !r.issues.length).length, seconds: reports.reduce((n, r) => r.checked && !r.issues.length ? n + r.seconds : n, 0),
});
