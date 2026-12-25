# spero-check

Find bad robot recordings before you pay for them. This is the machine check of [Claspero](https://claspero.com), an encrypted procurement protocol for robot training data on Solana. It reads CSV, TSV and JSON Lines, sends nothing to a server, and has no runtime dependencies.

It finds:

- recordings that are too short or too long
- time gaps, and time that goes back
- rows with missing joint data
- missing camera frame numbers
- damaged lines in a JSON Lines file
- the same file two times, and near copies

## Command line

Clone this repository, then build the package:

```sh
npm ci
node dist/cli.js recordings/
node dist/cli.js --rules rules.json recordings/*.csv
```

```json
{ "min": 10, "max": 60, "gap": 200, "joints": true, "frames": true, "copies": true }
```

Add `--json` to print the report as JSON for a script.

A rule that is not in the file keeps the value above. An unknown rule stops the tool, so a spelling error cannot hide a check.

`min` and `max` are seconds. `gap` is the largest time between two rows, in milliseconds. The [recording format](https://docs.claspero.com/recording-format) shows the column names.

Exit code 1 means that a check failed. Exit code 2 means that the command could not run.

### Extra rules

These rules run only when the rules file has them.

| Rule | Finds |
|---|---|
| `still` | No joint value changes for more than this number of seconds |
| `jump` | A joint value changes by more than this between two rows. Use the unit of the recording |
| `rate` | Fewer rows for each second than this, as an average |

## Library

```ts
import { checkAll, parse } from "spero-check";

const reports = checkAll([{ name: "a.csv", hash, rec: parse("a.csv", text) }], rules);
reports[0].issues; // [] when the file is good
```

`summary(reports)` gives the totals: files, passed, failed, unchecked, and the seconds of good data.

`hash` is a text that is the same only for the same file, for example SHA-256.

## What it cannot do

- It does not look at video, and it cannot tell you if the robot did the task.
- It can miss a copy that was cut or changed in speed.
- A person can make false data that passes every rule. Look at the sample too.

## Develop

```sh
npm ci
npm run typecheck
npm test
```

## License

Apache-2.0
