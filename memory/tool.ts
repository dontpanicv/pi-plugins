// The `memory` tool as the agents get it: Claude's memory tool by its name, commands and arguments, offered to the model
// itself, not behind code mode, since Claude knows it that way. Each command runs on the server, on the memory as the
// agents hold it at the call. `placeTool` is the same for scripts on another place's memory, for an agent given Admin there.

import {
	arr,
	bool,
	type Context,
	described,
	int,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import { type MemoryCommand, type MemoryId, MemoryKind, type Reply } from "./contract.ts";
import { DESCRIPTION } from "./guide.ts";
import { MEMORY_TOOL, PlaceMemories } from "./own.ts";

/** The tool's fields: one flat object, as Claude's memory tool has them (a union of objects is no schema for all APIs). */
const FIELDS = {
	command: oneOf("view", "create", "str_replace", "insert", "delete", "rename"),
	path: opt(described(str(), "The file or directory, such as /memories/topic.md: every command but `rename`.")),
	view_range: opt(described(arr(int()), "`view`: the first and the last line to show, -1 for the file's end.")),
	file_text: opt(described(str(), "`create`: the new file's text.")),
	old_str: opt(described(str(), "`str_replace`: the text to replace, exactly as it is in the file, once.")),
	new_str: opt(described(str(), "`str_replace`: what takes its place; left out, `old_str` is deleted.")),
	insert_line: opt(described(int(), "`insert`: the line to insert after; 0 for the start.")),
	insert_text: opt(described(str(), "`insert`: the text to insert.")),
	old_path: opt(described(str(), "`rename`: the file or directory to move.")),
	new_path: opt(described(str(), "`rename`: its new path.")),
};

const Parameters = obj(FIELDS);

/** The tool's arguments (see `Parameters`). */
export type MemoryArguments = Static<typeof Parameters>;

/** What each command can't do without. */
const NEEDS = {
	view: ["path"],
	create: ["path", "file_text"],
	str_replace: ["path", "old_str"],
	insert: ["path", "insert_line", "insert_text"],
	delete: ["path"],
	rename: ["old_path", "new_path"],
} as const satisfies Record<MemoryArguments["command"], readonly (keyof MemoryArguments)[]>;

/** What else a command takes. */
const TAKES: Partial<Record<MemoryArguments["command"], keyof MemoryArguments>> = {
	view: "view_range",
	str_replace: "new_str",
};

/** The command `args` ask for, without arguments of other commands; the text of an error when one is missing. */
export function commandOf(args: MemoryArguments): MemoryCommand | string {
	const { command } = args;
	const needs: readonly (keyof MemoryArguments)[] = NEEDS[command];
	const missing = needs.filter((name) => args[name] === undefined);
	if (missing.length > 0)
		return `Error: Missing required parameter for command \`${command}\`: ${missing.map((name) => `\`${name}\``).join(", ")}`;
	const takes = [...needs, ...(TAKES[command] === undefined ? [] : [TAKES[command]])];
	const given = takes.filter((name) => args[name] !== undefined).map((name) => [name, args[name]]);
	// What `NEEDS` and `TAKES` name is the command's schema, which the server checks again.
	return { command, ...Object.fromEntries(given) } as MemoryCommand;
}

/** Runs what `args` ask for on `memory`, as the agents may now. */
async function ran(memory: MemoryId, args: MemoryArguments, context: Context): Promise<Reply> {
	const command = commandOf(args);
	if (typeof command === "string") return { text: command, error: true };
	return chord(
		async (ctx) =>
			command.command === "view"
				? (await getThingWith(MemoryKind, memory, "read", ctx)).view(command, ctx)
				: (await getThingWith(MemoryKind, memory, "write", ctx)).run(command, ctx),
		context,
	);
}

/** The `memory` tool over memory `memory`. */
export function memoryTool(memory: MemoryId) {
	return defineTool({
		name: MEMORY_TOOL,
		description: DESCRIPTION,
		direct: true,
		parameters: Parameters,
		execute: async (args, _api, context) => {
			const { text, error } = await ran(memory, args, context);
			return { output: [{ type: "text", text }], ...(error ? { isError: true as const } : {}) };
		},
	});
}

/** The kind's own tool, for scripts: a command on the memory of another place. */
export function placeTool() {
	return defineTool({
		name: "run",
		description:
			`Runs a command of the \`${MEMORY_TOOL}\` tool on the memory of another place you are Admin in, made when it has ` +
			"none: to bring notes into it that someone asked you to. A new file that has its own `modified` keeps it. " +
			"Answers `{ text, error }`, the command's text and whether it is an error.",
		parameters: obj({
			workspace: described(WorkspaceId, "The place: a row's `workspace` from pi__things__workspace__workspaces."),
			...FIELDS,
		}),
		structuredOutputSchema: obj({ text: str(), error: bool() }),
		execute: async ({ workspace, ...args }, _api, context) => {
			const { memory } = await chord(
				async (ctx) => (await ctx.get(PlaceMemories, {})).ensure({ workspace }, ctx),
				context,
			);
			return answered(await ran(memory, args, context));
		},
	});
}
