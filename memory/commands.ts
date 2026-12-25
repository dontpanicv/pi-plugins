// Claude's memory tool (`memory_20250818`) over a memory's files: its six commands with the return strings its
// documentation gives. Each runs whole in one transaction on the files as they are at its turn, so commands of several
// sessions at once never write over each other: `str_replace` and `insert` change the text as it is now, and `create`
// never replaces a file with something in it.

import type { MemoryCommand, Reply } from "./contract.ts";
import { indexReport } from "./index-file.ts";
import { checkedPath, directoriesAbove, INDEX, ROOT, within } from "./paths.ts";
import { secretIn } from "./secrets.ts";

/** The largest file, in bytes of UTF-8. */
export const FILE_BYTES = 100_000;

/** The most files in one memory. */
export const FILES_MAX = 500;

/** How much text one `view` answers; the rest is read with `view_range`. */
const VIEW_CHARACTERS = 16_000;

/** How many lines around an edit its answer shows. */
const AROUND = 4;

/** A memory's files, read and written in one transaction. The index is always among them, empty until written. */
export type MemoryFiles = {
	/** Every file's path and size, by path. */
	list(): Promise<readonly { readonly path: string; readonly bytes: number }[]>;
	/** A file's text; `undefined`: no such file. */
	text(path: string): Promise<string | undefined>;
	put(path: string, text: string): void;
	drop(path: string): void;
};

/** Runs `command` on `files`; `stamp` marks a topic file's text as written now (`created`: by a `create`). */
export async function run(
	files: MemoryFiles,
	command: MemoryCommand,
	stamp: (text: string, created: boolean) => string,
): Promise<Reply> {
	const typed = command.command === "rename" ? command.old_path : command.path;
	const checked = checkedPath(typed);
	if (checked.kind === "refused") return failed(checked.why);
	const { path } = checked;
	/** Writes `text` at `at`, refused past the bounds or with a secret; answers `done`, with the index's report. */
	const write = (at: string, text: string, done: string): Reply => {
		const next = at === INDEX ? text : stamp(text, command.command === "create");
		const why = refusal(next);
		if (why !== undefined) return failed(why);
		files.put(at, next);
		const report = at === INDEX ? indexReport(next) : undefined;
		if (report === undefined) return ok(done);
		return report.error ? failed(report.text) : ok(`${done}\n${report.text}`);
	};
	switch (command.command) {
		case "view": {
			const text = await files.text(path);
			if (text !== undefined) return viewed(path, text, command.view_range);
			const listing = directory(path, await files.list());
			return listing === undefined
				? failed(`The path ${path} does not exist. Please provide a valid path.`)
				: ok(listing);
		}
		case "create": {
			const why = await notFree(files, path, "File");
			if (why !== undefined) return failed(why);
			return write(path, command.file_text, `File created successfully at: ${path}`);
		}
		case "str_replace": {
			const text = await files.text(path);
			if (text === undefined) return failed(`Error: The path ${path} does not exist. Please provide a valid path.`);
			const { old_str: old, new_str: next = "" } = command;
			const at = old === "" ? -1 : text.indexOf(old);
			if (at < 0)
				return failed(`No replacement was performed, old_str \`${old}\` did not appear verbatim in ${path}.`);
			const lines = [lineAt(text, at)];
			for (let more = text.indexOf(old, at + 1); more >= 0; more = text.indexOf(old, more + 1))
				lines.push(lineAt(text, more));
			if (lines.length > 1)
				return failed(
					`No replacement was performed. Multiple occurrences of old_str \`${old}\` in lines: ` +
						`${lines.join(", ")}. Please ensure it is unique`,
				);
			const changed = text.slice(0, at) + next + text.slice(at + old.length);
			const from = Math.max(1, lines[0]! - AROUND);
			const to = lineAt(changed, at + next.length) + AROUND;
			return write(path, changed, `The memory file has been edited.\n${numbered(changed, from, to)}`);
		}
		case "insert": {
			const text = await files.text(path);
			if (text === undefined) return failed(`Error: The path ${path} does not exist`);
			const lines = linesOf(text);
			const { insert_line: after, insert_text: added } = command;
			if (after < 0 || after > lines.length)
				return failed(
					`Error: Invalid \`insert_line\` parameter: ${after}. ` +
						`It should be within the range of lines of the file: [0, ${lines.length}]`,
				);
			lines.splice(after, 0, added.replace(/\n$/, ""));
			return write(path, `${lines.join("\n")}\n`, `The file ${path} has been edited.`);
		}
		case "delete": {
			if (path === ROOT) return failed(`Error: The ${ROOT} directory itself cannot be deleted`);
			if (path === INDEX) return failed(`Error: ${INDEX} is the index and cannot be deleted. Edit it instead`);
			const gone = (await files.list()).filter((file) => within(file.path, path));
			if (gone.length === 0) return failed(`Error: The path ${path} does not exist`);
			for (const file of gone) files.drop(file.path);
			return ok(`Successfully deleted ${path}`);
		}
		case "rename": {
			const to = checkedPath(command.new_path);
			if (to.kind === "refused") return failed(to.why);
			if (path === ROOT) return failed(`Error: The ${ROOT} directory itself cannot be renamed`);
			if (path === INDEX) return failed(`Error: ${INDEX} is the index and cannot be renamed`);
			const moved = (await files.list()).filter((file) => within(file.path, path));
			if (moved.length === 0) return failed(`Error: The path ${path} does not exist`);
			const why = await notFree(files, to.path, "The destination", moved.length);
			if (why !== undefined) return failed(why);
			if (within(to.path, path)) return failed(`Error: The destination ${to.path} is inside ${path}`);
			// Checked whole before anything is written: a move is all of its files or none.
			const next = moved.map((file) => checkedPath(to.path + file.path.slice(path.length)));
			const long = next.find((each) => each.kind === "refused");
			if (long?.kind === "refused") return failed(long.why);
			const texts = await Promise.all(moved.map((file) => files.text(file.path)));
			moved.forEach((file, at) => {
				files.drop(file.path);
				const place = next[at]!;
				if (place.kind === "path") files.put(place.path, texts[at] ?? "");
			});
			return ok(`Successfully renamed ${path} to ${to.path}`);
		}
	}
}

/** Why `text` can't be a file's; `undefined`: it can. */
export function refusal(text: string): string | undefined {
	const bytes = Buffer.byteLength(text);
	if (bytes > FILE_BYTES)
		return `Error: The file would be ${bytes} bytes, over the limit of ${FILE_BYTES}. Split it into topic files`;
	const secret = secretIn(text);
	if (secret === undefined) return undefined;
	return `Error: Nothing was written: the text seems to hold ${secret}. Memory never stores secrets; note where it is kept instead`;
}

/**
 * Why no file can be made at `path` (`what` names it in the refusal), `replaced` files going for it; `undefined`: one
 * can. The index counts as free while it is empty: it is always there, and its first text is a `create` like any.
 */
async function notFree(files: MemoryFiles, path: string, what: string, replaced = 0): Promise<string | undefined> {
	const list = await files.list();
	const blank = path === INDEX && replaced === 0 && (await files.text(INDEX))?.trim() === "";
	if (path === ROOT || (!blank && list.some((file) => within(file.path, path))))
		return `Error: ${what} ${path} already exists`;
	const above = directoriesAbove(path).find((name) => list.some((file) => file.path === name));
	if (above !== undefined) return `Error: ${above} is a file, not a directory`;
	if (!blank && replaced === 0 && list.length >= FILES_MAX)
		return `Error: The memory has ${FILES_MAX} files, its limit. Merge or delete stale ones first`;
	return undefined;
}

function ok(text: string): Reply {
	return { text, error: false };
}

function failed(text: string): Reply {
	return { text, error: true };
}

/** `text`'s lines: a line break at its end starts no line of its own; none in an empty text. */
function linesOf(text: string): string[] {
	return text === "" ? [] : text.replace(/\n$/, "").split("\n");
}

/** The number of the line character `at` of `text` is in, from 1. */
function lineAt(text: string, at: number): number {
	let line = 1;
	for (let next = text.indexOf("\n"); next >= 0 && next < at; next = text.indexOf("\n", next + 1)) line += 1;
	return line;
}

/** Lines `from` to `to` of `text` as the tool shows them: the number six wide, a tab, the line. */
function numbered(text: string, from: number, to: number): string {
	return linesOf(text)
		.slice(from - 1, to)
		.map((line, at) => `${String(from + at).padStart(6)}\t${line}`)
		.join("\n");
}

/** A file's view, or the lines `range` asks for (`[start, end]`, -1 the end), at most `VIEW_CHARACTERS` of it. */
function viewed(path: string, text: string, range: readonly number[] | undefined): Reply {
	const count = Math.max(1, linesOf(text).length);
	const [from = 1, asked = -1] = range ?? [];
	const to = asked === -1 ? count : asked;
	if (range !== undefined && (range.length !== 2 || from < 1 || from > count || to < from))
		return failed(
			`Error: Invalid \`view_range\` parameter: [${range.join(", ")}]. ` +
				`It should be two lines of the file in order, within [1, ${count}], or -1 for its end`,
		);
	const shown = numbered(text === "" ? "\n" : text, from, to).split("\n");
	let characters = 0;
	const fits = shown.findIndex((line) => {
		characters += line.length + 1;
		return characters > VIEW_CHARACTERS;
	});
	// One line at least: a longer one could never be read otherwise.
	const kept = fits < 0 ? shown : shown.slice(0, Math.max(1, fits));
	const rest =
		kept.length === shown.length
			? ""
			: `\n(Cut here: the file has ${count} lines. View the rest with view_range [${from + kept.length}, -1].)`;
	return ok(`Here's the content of ${path} with line numbers:\n${kept.join("\n")}${rest}`);
}

/** The listing of directory `path` two levels deep; `undefined`: nothing is in it. */
function directory(path: string, files: readonly { readonly path: string; readonly bytes: number }[]) {
	const sizes = new Map<string, number>();
	const inside = files.filter((file) => file.path.startsWith(`${path}/`));
	if (inside.length === 0) return undefined;
	for (const file of inside) {
		const names = file.path.slice(path.length + 1).split("/");
		if (names.some((name) => name.startsWith(".") || name === "node_modules")) continue;
		for (const at of [path, ...names.map((_name, depth) => `${path}/${names.slice(0, depth + 1).join("/")}`)])
			sizes.set(at, (sizes.get(at) ?? 0) + file.bytes);
	}
	const depth = (at: string) => at.slice(path.length).split("/").length - 1;
	const rows = [...sizes].filter(([at]) => depth(at) <= 2).sort(([a], [b]) => (a < b ? -1 : 1));
	return (
		`Here're the files and directories up to 2 levels deep in ${path}, excluding hidden items and node_modules:\n` +
		(rows.length === 0 ? [[path, 0] as const] : rows).map(([at, bytes]) => `${size(bytes)}\t${at}`).join("\n")
	);
}

/** `bytes` as `ls -h` words them: `0`, `1.5K`, `1.2M`. */
export function size(bytes: number): string {
	if (bytes === 0) return "0";
	const tenths = (unit: number) => (Math.ceil((bytes / unit) * 10) / 10).toFixed(1);
	return bytes < 1024 * 1024 ? `${tenths(1024)}K` : `${tenths(1024 * 1024)}M`;
}
