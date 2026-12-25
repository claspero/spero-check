# Changelog

## v0.11.0

- Damaged JSON lines have their own message. Before, the report said that a time value was missing.

## v0.10.0

- `summary`: the totals of a batch. The command line tool shows them in the last line.

## v0.9.0

- Each report shows `rate`, the rows for each second. Extra rule `rate`: set a minimum.

## v0.8.0

- Extra rule `jump`: find a joint value that changes too much between two rows.

## v0.7.0

- Extra rule `still`: find a part where no joint moves.

## v0.6.0

- A rules file can have only the rules that you change. An unknown rule stops the tool.

## v0.5.0

- Folders: give the tool a folder and it checks each file in it.

## v0.4.0

- TSV recordings.

## v0.3.0

- Quoted CSV fields: a field can contain a comma or a quote. Before, such a row moved its values to the wrong columns.

## v0.2.0

- `--json`: print the report as JSON for a script.

## v0.1.0

- Machine check for CSV and JSONL recordings: length, time gaps, joint data, camera frames, same files and near copies.
- Command line tool: `spero-check`.
