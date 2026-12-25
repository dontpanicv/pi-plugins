// The memory kind (`vojtech.memory.memory`): the notes the agents of a place's sessions keep in files, read by every
// session right below the place. One per place, made by the plugin once a session works there. Data only.

import {
	admin,
	arr,
	bool,
	EpochMs,
	editor,
	type IdOf,
	int,
	lit,
	method,
	nul,
	obj,
	opt,
	participant,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { memoryPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The most text a call carries: a loose bound before the memory's own (`FILE_BYTES`) says what is too much. */
const Text = str({ max: 1_000_000 });

const Path = str({ max: 1_000 });

/** A file as the lists have it; `rev` names its text now ("": an index nobody wrote yet). */
export const MemoryFile = obj({ path: str(), bytes: int(), rev: str(), updatedAt: EpochMs });

/** A file as the lists have it (see `MemoryFile`). */
export type MemoryFile = Static<typeof MemoryFile>;

/** Claude's memory tool's `view`. */
export const ViewCommand = obj({ command: lit("view"), path: Path, view_range: opt(arr(int(), { max: 10 })) });

/** Claude's memory tool's commands that write, with its names and arguments. */
export const WriteCommand = union([
	obj({ command: lit("create"), path: Path, file_text: Text }),
	obj({ command: lit("str_replace"), path: Path, old_str: Text, new_str: opt(Text) }),
	obj({ command: lit("insert"), path: Path, insert_line: int(), insert_text: Text }),
	obj({ command: lit("delete"), path: Path }),
	obj({ command: lit("rename"), old_path: Path, new_path: Path }),
]);

/** A command of the memory tool. */
export type MemoryCommand = Static<typeof ViewCommand> | Static<typeof WriteCommand>;

/** What a command answers the agent: its text, and whether it is an error. */
export const Reply = obj({ text: str(), error: bool() });

/** What a command answers (see `Reply`). */
export type Reply = Static<typeof Reply>;

/** The memory's one view. */
export const MemoryView = memoryPlugin.view("memory");

/**
 * A place's memory. Read gives the files; Write includes it and changes them (the agents by the tool's commands,
 * people by saving and deleting); Edit switches the memory off and on, for people: a session's own agents don't.
 */
export const MemoryKind = memoryPlugin.thing("memory", {
	version: 1,
	// No `make`: the plugin makes each place's. One per place, the nearest one a session's (`override`).
	override: true,
	state: {
		/** Whether the agents have it. */
		enabled: bool(),
		/** The index as sessions load it: the start of MEMORY.md. */
		index: obj({ text: str(), cut: bool() }),
		/** Every file, by path, the index first. */
		files: arr(MemoryFile),
	},
	methods: {
		/** Runs the memory tool's `view`. */
		view: method(ViewCommand, Reply),
		/** Runs one of the memory tool's writing commands, on the files as they are at its turn. */
		run: method(WriteCommand, Reply),
		/** A file's text with the `rev` it has; `null`: no such file. */
		readFile: method(obj({ path: Path }), union([obj({ text: str(), rev: str() }), nul()])),
		/** Saves a file a person edited from `rev`; `changed`, writing nothing, when it is another text by now or gone. */
		saveFile: method(
			obj({ path: Path, text: Text, rev: str() }),
			union([obj({ kind: lit("saved"), rev: str() }), obj({ kind: lit("changed") })]),
		),
		/** Deletes a file, never the index; one that is gone already is no error. */
		deleteFile: method(obj({ path: Path })),
		/** Gives the agents the memory, or takes it from them; the files stay. */
		setEnabled: method(obj({ enabled: bool() })),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["enabled", "index", "files", "view", "readFile"],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "run", "saveFile", "deleteFile"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "setEnabled"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: obj({}),
});

/** A memory's id. */
export type MemoryId = IdOf<typeof MemoryKind>;

/** A memory's id (see `MemoryId`). */
export const MemoryId = str<MemoryId>();
