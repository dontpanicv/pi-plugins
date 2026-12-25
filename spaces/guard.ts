// What an agent may not call here, whatever tool, script or subagent makes the call: a Space changes no files and runs no
// commands, a read-only thread calls only what reads. Pure.

import { CredentialRun, Terminals } from "./tool-names.ts";

/** A call's arguments as the model wrote them. */
type Args = Readonly<Record<string, unknown>>;

/** What changes files or runs commands: Pi's coding tools, terminals, a command with a credential. */
const CHANGES = new Set(["edit", "write", "bash", Terminals.open, Terminals.send, CredentialRun]);

/** Why a Space's call is refused; undefined: it isn't. */
export function refusedInSpace(name: string): string | undefined {
	if (!CHANGES.has(name)) return undefined;
	return "A Space changes no files and runs no commands. Look with read, list_files, search_files and git_read; for anything more, start a thread.";
}

/** What a read-only thread may call: what reads, asks the person, or runs a script (whose calls are checked again). */
const READS = new Set([
	"read",
	"codemode",
	"handoff",
	"ask_person",
	"list_files",
	"search_files",
	"git_read",
	"pi__context__tools__search",
	"pi__context__tools__read",
	"pi__docs__tools__list",
	"pi__docs__tools__read",
	"pi__things__workspace__things",
	"pi__things__workspace__workspaces",
	"pi__things__workspace__ask",
	"pi__markdown_documents__document__read",
	"web_search",
	"web_fetch",
	"mcp__radius__tools_webFetch_run",
	"mcp__radius__tools_webSearch_run",
]);

/** Why a read-only thread's call is refused; undefined: it isn't. */
export function refusedReadOnly(name: string, args: Args): string | undefined {
	if (READS.has(name) || (name === "memory" && args.command === "view")) return undefined;
	return "You are a read-only thread: you look and report, and change nothing. Say in your final message what should be done.";
}
