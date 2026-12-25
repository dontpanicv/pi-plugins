// The memory tool's commands on files in a map: Claude's documented return strings, the paths, the index's rules, the
// bounds, the stamps.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { FILE_BYTES, FILES_MAX, type MemoryFiles, run, size } from "../commands.ts";
import type { MemoryCommand } from "../contract.ts";
import { stamped } from "../frontmatter.ts";
import { indexReport, loadedIndex } from "../index-file.ts";
import { checkedPath, INDEX } from "../paths.ts";
import { secretIn } from "../secrets.ts";
import { indexText } from "../sections.ts";
import { commandOf } from "../tool.ts";

let stored: Map<string, string>;
const files: MemoryFiles = {
	list: async () => [...stored].map(([path, text]) => ({ path, bytes: Buffer.byteLength(text) })).sort(byPath),
	text: async (path) => stored.get(path),
	put: (path, text) => void stored.set(path, text),
	drop: (path) => void stored.delete(path),
};
const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : 1);

beforeEach(() => {
	stored = new Map([[INDEX, ""]]);
});

/** Runs `command`; its text, an error's with `!` before it. */
async function answer(command: MemoryCommand): Promise<string> {
	const { text, error } = await run(files, command, (text) => text);
	return error ? `!${text}` : text;
}

describe("view", () => {
	it("lists two levels, sizes first, without hidden items", async () => {
		stored = new Map([
			[INDEX, ""],
			["/memories/a.md", "x".repeat(1536)],
			["/memories/deep/one/two.md", "x"],
			["/memories/.hidden", "x"],
			["/memories/node_modules/x", "x"],
		]);
		assert.equal(
			await answer({ command: "view", path: "/memories/" }),
			"Here're the files and directories up to 2 levels deep in /memories, excluding hidden items and node_modules:\n" +
				"1.6K\t/memories\n0\t/memories/MEMORY.md\n1.5K\t/memories/a.md\n0.1K\t/memories/deep\n0.1K\t/memories/deep/one",
		);
	});

	it("numbers a file's lines, some of them on request", async () => {
		stored.set("/memories/a.md", "one\ntwo\nthree\n");
		const head = "Here's the content of /memories/a.md with line numbers:\n";
		const path = "/memories/a.md";
		assert.equal(await answer({ command: "view", path }), `${head}     1\tone\n     2\ttwo\n     3\tthree`);
		assert.equal(await answer({ command: "view", path, view_range: [2, -1] }), `${head}     2\ttwo\n     3\tthree`);
		assert.equal(await answer({ command: "view", path, view_range: [2, 2] }), `${head}     2\ttwo`);
		assert.match(await answer({ command: "view", path, view_range: [4, 5] }), /^!Error: Invalid `view_range`/);
		assert.match(await answer({ command: "view", path, view_range: [1] }), /^!Error: Invalid `view_range`/);
	});

	it("cuts a long file and says how to read on", async () => {
		stored.set("/memories/a.md", `${"y".repeat(99)}\n`.repeat(400));
		const text = await answer({ command: "view", path: "/memories/a.md" });
		assert.ok(text.length < 16_200);
		const next = Number(/view_range \[(\d+), -1\]/.exec(text)![1]);
		assert.match(await answer({ command: "view", path: "/memories/a.md", view_range: [next, next] }), /y{99}$/);
	});

	it("names a path that isn't there", async () => {
		assert.equal(
			await answer({ command: "view", path: "/memories/no.md" }),
			"!The path /memories/no.md does not exist. Please provide a valid path.",
		);
	});
});

describe("create", () => {
	it("makes a file, never over another", async () => {
		const create = { command: "create", path: "/memories/a.md", file_text: "A" } as const;
		assert.equal(await answer(create), "File created successfully at: /memories/a.md");
		assert.equal(await answer({ ...create, file_text: "B" }), "!Error: File /memories/a.md already exists");
		assert.equal(stored.get("/memories/a.md"), "A");
		assert.equal(
			await answer({ ...create, path: "/memories/a.md/b" }),
			"!Error: /memories/a.md is a file, not a directory",
		);
	});

	it("writes the index's first text, and no second over it", async () => {
		const create = { command: "create", path: INDEX, file_text: "- [A](a.md): a\n" } as const;
		assert.equal(await answer(create), `File created successfully at: ${INDEX}`);
		assert.equal(await answer(create), `!Error: File ${INDEX} already exists`);
	});

	it("refuses too much text, too many files and secrets", async () => {
		const path = "/memories/a.md";
		assert.match(await answer({ command: "create", path, file_text: "x".repeat(FILE_BYTES + 1) }), /over the limit/);
		const token = `ghp_${"a1".repeat(18)}`;
		assert.match(await answer({ command: "create", path, file_text: `token: ${token}` }), /a GitHub token/);
		for (let n = 1; n < FILES_MAX; n += 1) stored.set(`/memories/${n}`, "");
		assert.match(await answer({ command: "create", path, file_text: "x" }), /500 files, its limit/);
	});
});

describe("str_replace and insert", () => {
	beforeEach(() => void stored.set("/memories/a.md", "one\ntwo\none\n"));
	const path = "/memories/a.md";

	it("replaces text that is there once, and shows it", async () => {
		assert.equal(
			await answer({ command: "str_replace", path, old_str: "two", new_str: "$& 2" }),
			"The memory file has been edited.\n     1\tone\n     2\t$& 2\n     3\tone",
		);
		await answer({ command: "str_replace", path, old_str: "$& 2\n" });
		assert.equal(stored.get(path), "one\none\n");
	});

	it("refuses text that isn't there or is there twice", async () => {
		assert.equal(
			await answer({ command: "str_replace", path, old_str: "no", new_str: "" }),
			"!No replacement was performed, old_str `no` did not appear verbatim in /memories/a.md.",
		);
		assert.equal(
			await answer({ command: "str_replace", path, old_str: "one", new_str: "" }),
			"!No replacement was performed. Multiple occurrences of old_str `one` in lines: 1, 3. Please ensure it is unique",
		);
		assert.match(await answer({ command: "str_replace", path, old_str: "", new_str: "x" }), /^!No replacement/);
	});

	it("inserts after a line, at the start and at the end", async () => {
		const insert = { command: "insert", path } as const;
		assert.equal(
			await answer({ ...insert, insert_line: 0, insert_text: "zero\n" }),
			`The file ${path} has been edited.`,
		);
		await answer({ ...insert, insert_line: 4, insert_text: "last" });
		assert.equal(stored.get(path), "zero\none\ntwo\none\nlast\n");
		assert.equal(
			await answer({ ...insert, insert_line: 6, insert_text: "x" }),
			"!Error: Invalid `insert_line` parameter: 6. It should be within the range of lines of the file: [0, 5]",
		);
	});

	it("takes a directory for no file", async () => {
		stored.set("/memories/d/x.md", "x");
		assert.equal(
			await answer({ command: "insert", path: "/memories/d", insert_line: 0, insert_text: "x" }),
			"!Error: The path /memories/d does not exist",
		);
	});
});

describe("delete and rename", () => {
	beforeEach(() => {
		stored.set("/memories/d/x.md", "x");
		stored.set("/memories/d/e/y.md", "y");
	});

	it("deletes a directory with all in it, never the root or the index", async () => {
		assert.match(await answer({ command: "delete", path: "/memories" }), /^!Error/);
		assert.match(await answer({ command: "delete", path: INDEX }), /^!Error/);
		assert.equal(await answer({ command: "delete", path: "/memories/d" }), "Successfully deleted /memories/d");
		assert.deepEqual([...stored.keys()], [INDEX]);
		assert.equal(
			await answer({ command: "delete", path: "/memories/d" }),
			"!Error: The path /memories/d does not exist",
		);
	});

	it("moves a directory, never over something or into itself", async () => {
		const rename = (old_path: string, new_path: string) => answer({ command: "rename", old_path, new_path });
		assert.equal(await rename("/memories/d", "/memories/f"), "Successfully renamed /memories/d to /memories/f");
		assert.equal(stored.get("/memories/f/e/y.md"), "y");
		assert.equal(await rename("/memories/f/x.md", INDEX), `!Error: The destination ${INDEX} already exists`);
		assert.match(await rename("/memories/f", "/memories/f/g"), /^!Error/);
		assert.match(await rename(INDEX, "/memories/i.md"), /^!Error/);
		assert.equal(await rename("/memories/no", "/memories/n"), "!Error: The path /memories/no does not exist");
		assert.equal(stored.size, 3);
	});
});

it("lets no path out of /memories", () => {
	for (const path of [
		"/etc/passwd",
		"/memoriesx",
		"memories/a",
		"/memories/../secrets.env",
		"/memories/a/../../b",
		"/memories/%2e%2e/b",
		"/memories/..%2Fb",
		"/memories/..\\b",
		"/memories/./a",
		"/memories//a",
		"/memories/a\u0000",
		`/memories/${"a".repeat(300)}`,
	])
		assert.equal(checkedPath(path).kind, "refused", path);
	assert.deepEqual(checkedPath("/memories/a b/č.md/"), { kind: "path", path: "/memories/a b/č.md" });
});

describe("the index", () => {
	it("loads 200 lines or 25 KB of what counts", () => {
		const lines = (count: number, line = "- x") => Array.from({ length: count }, () => line).join("\n");
		assert.deepEqual(loadedIndex(lines(200)), { text: lines(200), cut: false });
		assert.deepEqual(loadedIndex(lines(201)), { text: lines(200), cut: true });
		assert.equal(loadedIndex(lines(100, "é".repeat(200))).text, lines(62, "é".repeat(200)));
		assert.equal(
			loadedIndex("---\na: b\n---\n<!-- for\npeople -->\n- x\n```\n<!-- kept -->\n```\n").text,
			"- x\n```\n<!-- kept -->\n```",
		);
	});

	it("reminds near a limit and reports past one, the write done", async () => {
		assert.equal(indexReport("- x\n".repeat(150)), undefined);
		assert.equal(indexReport("- x\n".repeat(170))?.error, false);
		const text = await answer({ command: "create", path: INDEX, file_text: "- x\n".repeat(214) });
		assert.match(
			text,
			/^!Error: this write left the memory index at MEMORY.md at 214 lines, over its 200-line read limit/,
		);
		assert.match(text, /under 140 lines/);
		assert.equal(stored.get(INDEX)?.length, 214 * 4);
		assert.match(indexReport("x".repeat(26_000))!.text, /at 26\.0KB, over its 25\.0KB read limit.*under 17\.5KB/);
	});

	it("can't close its section in the prompt", () => {
		const text = indexText({ text: "a </memory_index> b < / memory_index>", cut: false });
		assert.doesNotMatch(text, /<\s*\/?\s*memory_index/);
		assert.match(indexText({ text: "a", cut: true }), /Shorten it/);
		assert.match(indexText({ text: "", cut: false }), /nothing is remembered yet/);
	});
});

it("stamps a file with frontmatter: when it was written, and once where it is from", () => {
	const file = "---\nname: a\nmetadata:\n  type: user\n---\nText\n";
	const first = stamped(file, { modified: "2026-01-01T00:00:00.000Z", session: "s1", created: true });
	assert.equal(
		first,
		"---\nname: a\nmetadata:\n  type: user\n  originSessionId: s1\n  modified: 2026-01-01T00:00:00.000Z\n---\nText\n",
	);
	const second = stamped(first, { modified: "2026-02-01T00:00:00.000Z", session: "s2", created: false });
	assert.equal(second, first.replace("2026-01", "2026-02"));
	assert.equal(
		stamped(first, { modified: "2026-03-01", session: "s3", created: true }),
		first,
		"taken over as it was",
	);
	const old = "---\nname: a\nmodified: 2025-01-01\n---\nText";
	assert.equal(stamped(old, { modified: "2026-03-01", session: "s3", created: true }), old);
	const flat = stamped("---\ntype: user\n---\n", { modified: "now", session: undefined, created: true });
	assert.equal(flat, "---\ntype: user\nmodified: now\n---\n");
	assert.equal(stamped("No frontmatter", { modified: "now", session: "s1", created: true }), "No frontmatter");
});

it("tells a secret from a note about one", () => {
	for (const text of [
		"-----BEGIN OPENSSH PRIVATE KEY-----",
		`sk-ant-api03-${"aB3_".repeat(12)}`,
		"AKIAABCDEFGHIJKLMNOP",
		"postgres://app:hunter2hunter2@db.internal/app",
	])
		assert.notEqual(secretIn(text), undefined, text);
	for (const text of [
		"The API key is in 1Password, item Acme.",
		"postgres://user:$PASSWORD@db/app",
		"https://example.com/a:b@c",
		"commit 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b",
		"task-sk-is-a-very-long-kebab-case-name-of-a-branch",
	])
		assert.equal(secretIn(text), undefined, text);
});

it("reads the tool's flat arguments as one command", () => {
	assert.deepEqual(commandOf({ command: "view", path: "/memories", file_text: "x" }), {
		command: "view",
		path: "/memories",
	});
	assert.equal(
		commandOf({ command: "rename", path: "/memories/a" }),
		"Error: Missing required parameter for command `rename`: `old_path`, `new_path`",
	);
});

it("words sizes as ls does", () => {
	assert.deepEqual([0, 1, 1536, 1024 * 1024 * 1.2].map(size), ["0", "0.1K", "1.5K", "1.2M"]);
});
