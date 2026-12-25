// Every memory's files (`MemoryStore`), by the memory's thing id: what the lists show in one table, the texts in
// another, so a list never reads a text. Every write is one transaction reading what it changes, so writes of several
// sessions at once each land on the other's result. It checks no caller: the things layer admits them.

import {
	and,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	int,
	invalid,
	lit,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	str,
	type Tx,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { FILES_MAX, type MemoryFiles, refusal, run } from "./commands.ts";
import { MemoryFile, MemoryId, Reply, ViewCommand, WriteCommand } from "./contract.ts";
import { stamped } from "./frontmatter.ts";
import { messages } from "./messages.ts";
import { checkedPath, INDEX } from "./paths.ts";
import { memoryPlugin } from "./plugin.ts";
import { secretIn } from "./secrets.ts";

/** Which file: its memory and its path. */
const At = obj({ memory: MemoryId, path: str() });

/** What a save did: written, its new `rev`, or nothing, the file being another by now. */
const Saved = union([obj({ kind: lit("saved"), rev: str() }), obj({ kind: lit("changed") })]);

/** Every memory's files; it checks no caller. */
export const MemoryStore = memoryPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** The files of memory `memory` that were written, by path. */
		files: queries(MemoryFile, { ofMemory: obj({ memory: MemoryId }) }),
		/** One file's text; no row while it was never written. */
		texts: queries(obj({ text: str() }), { one: At }),
		/** Runs a command of the memory tool, for the agents of session `session` when given. */
		run: method(
			obj({ memory: MemoryId, command: union([ViewCommand, WriteCommand]), session: opt(SessionId) }),
			Reply,
		),
		/** A file's text and `rev`; `null`: no such file. */
		read: method(At, union([obj({ text: str(), rev: str() }), nul()])),
		/** Saves a file a person edited from `rev`. */
		save: method(obj({ memory: MemoryId, path: str(), text: str(), rev: str() }), Saved),
		/** Deletes a file, never the index. */
		remove: method(At),
		/** Removes a memory's files. Safe to repeat. */
		clear: method(obj({ memory: MemoryId })),
	},
});

/** A file as the lists have it. */
const Files = memoryPlugin.table("files", {
	version: 1,
	columns: { memory: MemoryId, path: str(), bytes: int(), rev: str(), updatedAt: EpochMs },
	key: ["memory", "path"],
});

/** A file's text. */
const Texts = memoryPlugin.table("texts", {
	version: 1,
	columns: { memory: MemoryId, path: str(), text: str() },
	key: ["memory", "path"],
});

/** Memory `memory`'s files, by path: the key, the memory fixed. */
const ofMemory = ({ memory }: { memory: MemoryId }) =>
	query(Files)
		.where((row) => eq(row.memory, memory))
		.orderBy((row) => row.path);

/** Serves `MemoryStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(MemoryStore, (_params, self) => {
		const files = self.table(Files);
		const texts = self.table(Texts);
		/** Writes a file's text; answers its new `rev`. */
		const put = (tx: Tx, memory: MemoryId, path: string, text: string): string => {
			const rev = uuidv7();
			tx.put(files, { memory, path, bytes: Buffer.byteLength(text), rev, updatedAt: epochNow() });
			tx.put(texts, { memory, path, text });
			return rev;
		};
		const drop = (tx: Tx, memory: MemoryId, path: string): void => {
			tx.delete(files, { memory, path });
			tx.delete(texts, { memory, path });
		};
		/** A file's text; the index's is empty until written. */
		const textOf = async (tx: Tx, memory: MemoryId, path: string): Promise<string | undefined> =>
			(await tx.get(texts, { memory, path }))?.text ?? (path === INDEX ? "" : undefined);
		/** Memory `memory`'s files as the commands work on them. */
		const filesIn = (tx: Tx, memory: MemoryId): MemoryFiles => ({
			list: async () => {
				const { items } = await tx.page(files, ofMemory({ memory }), FILES_MAX + 1);
				const written = items.map(({ path, bytes }) => ({ path, bytes }));
				return written.some(({ path }) => path === INDEX) ? written : [{ path: INDEX, bytes: 0 }, ...written];
			},
			text: (path) => textOf(tx, memory, path),
			put: (path, text) => void put(tx, memory, path, text),
			drop: (path) => drop(tx, memory, path),
		});
		return {
			files: self.queries(
				files,
				{
					map: ({ path, bytes, rev, updatedAt }) => ({ path, bytes, rev, updatedAt }),
					reads: ["path", "bytes", "rev", "updatedAt"],
				},
				{ ofMemory },
			),
			texts: self.queries(
				texts,
				{ map: ({ text }) => ({ text }), reads: ["text"] },
				{
					// The key, whole.
					one: ({ memory, path }: { memory: MemoryId; path: string }) =>
						query(Texts).where((row) => and(eq(row.memory, memory), eq(row.path, path))),
				},
			),
			run: ({ memory, command, session }, ctx) =>
				self.tx((tx) => {
					const modified = new Date(epochNow()).toISOString();
					return run(filesIn(tx, memory), command, (text, created) =>
						stamped(text, { modified, session, created }),
					);
				}, ctx),
			read: ({ memory, path }, ctx) =>
				self.tx(async (tx) => {
					const text = await textOf(tx, memory, path);
					if (text === undefined) return null;
					return { text, rev: (await tx.get(files, { memory, path }))?.rev ?? "" };
				}, ctx),
			save: ({ memory, path, text, rev }, ctx) => {
				if (refusal(text) !== undefined)
					throw invalid("args", `memory: ${refusal(text)}`, {
						message: messages.message(secretIn(text) === undefined ? "tooLarge" : "secret"),
					});
				return self.tx(async (tx) => {
					const now = (await tx.get(files, { memory, path }))?.rev;
					// A file that is gone isn't brought back: whoever deleted it meant to. The index has no `rev` until written.
					if ((now ?? (path === INDEX ? "" : undefined)) !== rev) return { kind: "changed" as const };
					return { kind: "saved" as const, rev: put(tx, memory, path, text) };
				}, ctx);
			},
			remove: ({ memory, path }, ctx) => {
				const checked = checkedPath(path);
				if (checked.kind === "refused" || checked.path === INDEX)
					throw invalid("args", "memory: the index can't be deleted: empty it instead", {
						message: messages.message("noDeleteIndex"),
					});
				return self.tx(async (tx) => {
					drop(tx, memory, checked.path);
					return null;
				}, ctx);
			},
			clear: ({ memory }, ctx) =>
				self.tx(async (tx) => {
					// The keys' prefix: one statement each.
					tx.deleteWhere(files, (row) => eq(row.memory, memory));
					tx.deleteWhere(texts, (row) => eq(row.memory, memory));
					return null;
				}, ctx),
		};
	});
}
