// The memory on a real server with real session workers and the test model: what one session remembers is in the prompt
// of another session of the same place, of any workspace kind, and in none of another place; many sessions write at
// once; switched off, nothing of it is left.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	Place,
	TEST_MODEL_PROVIDER,
	TEST_PLACES,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { MemoryKind } from "../contract.ts";
import { INDEX } from "../paths.ts";
import { pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
/** A project of Pi's own kind, and a place of another plugin's. */
let project: WorkspaceId;
let place: WorkspaceId;

beforeEach(async () => {
	folder = ids.folder(await mkdtemp(join(tmpdir(), "memory-e2e-")));
	plugin = await pluginCopy();
	t = await testServer({ plugins: [plugin.dir, TEST_MODEL_PROVIDER, TEST_PLACES] }, context);
	owner = await machineOwner(t, context);
	[project, place] = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const at = { workspace: await things.pi({}, ctx), by: { kind: "person", person: owner.person } } as const;
		const { workspace: one } = await makeWorkspace(things, Project, { ...at, name: "One", input: { folder } }, ctx);
		const { workspace: two } = await makeWorkspace(things, Place, { ...at, name: "Two", input: {} }, ctx);
		return [one, two] as const;
	}, context);
});

afterEach(async () => {
	await t?.close(context);
	await plugin.remove();
	await rm(folder, { recursive: true, force: true });
});

it("remembers across the sessions of a place, and in no other place", async () => {
	for (const [at, other] of [
		[project, place],
		[place, project],
	] as const) {
		const fact = `Deploys go out on Thursdays (${at}).`;
		const topic = `---\nname: deploys\ndescription: when deploys go out\nmetadata:\n  type: project\n---\n${fact}\n`;
		const first = await session(at, [
			call({ command: "create", path: "/memories/deploys.md", file_text: topic }),
			call({ command: "insert", path: INDEX, insert_line: 0, insert_text: `- [Deploys](deploys.md): ${at}` }),
			"Saved.",
		]);
		assert.match(await asked(first, "Saved."), /<memory_index>.*nothing is remembered yet/);
		const second = await asked(
			await session(at, [call({ command: "view", path: "/memories/deploys.md" }), "Read."]),
			"Read.",
		);
		assert.ok(second.includes(`- [Deploys](deploys.md): ${at}`), "the index is in the prompt");
		assert.ok(second.includes(fact), "the file is read on demand");
		assert.ok(second.includes(`originSessionId: ${first}`), "and says where it is from");
		const elsewhere = await asked(await session(other, ["Hello."]), "Hello.");
		assert.ok(!elsewhere.includes(at), "another place's session knows nothing of it");
	}
});

it("keeps what sessions write at the same time", async () => {
	const sessions = await Promise.all(
		["a", "b", "c", "d"].map((name) =>
			session(project, [
				call({ command: "create", path: `/memories/${name}.md`, file_text: `Note ${name}` }),
				call({ command: "insert", path: INDEX, insert_line: 0, insert_text: `- [${name}](${name}.md)` }),
				"Saved.",
			]),
		),
	);
	await Promise.all(sessions.map((each) => asked(each, "Saved.")));
	await memoryOf(project, async (memory, ctx) => {
		const { text } = (await memory.readFile({ path: INDEX }, ctx))!;
		assert.deepEqual(
			text.trim().split("\n").sort(),
			["a", "b", "c", "d"].map((name) => `- [${name}](${name}.md)`),
		);
		assert.equal(memory.files.value.length, 5);
	});
});

it("gives nothing once switched off", async () => {
	const write = { command: "insert", path: INDEX, insert_line: 0, insert_text: "- the note" } as const;
	await asked(await session(project, [call(write), "Saved."]), "Saved.");
	await memoryOf(project, (memory, ctx) => memory.setEnabled({ enabled: false }, ctx));
	const off = await asked(await session(project, [call({ command: "view", path: INDEX }), "Done."]), "Done.");
	assert.doesNotMatch(off, /the note|memory_index/);
});

it("leaves out a session it is disabled for, without keeping it waiting", async () => {
	const insert = { command: "insert", path: INDEX, insert_line: 0, insert_text: "- the note" } as const;
	await asked(await session(project, [call(insert), "Saved."]), "Saved.");
	const quiet = await session(project, ["Hello."]);
	await asOwner(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: quiet, kind: MemoryKind.name, from: "" });
		const { rows } = await until(list.list, (rows) => rows.rows.length > 0, within("the memory from above", ctx));
		const here = await ctx.get(Workspace, { workspace: quiet });
		await withTicks(here, "hide")!.hideThing({ thing: rows[0]!.thing, shown: false }, ctx);
	});
	const before = performance.now();
	assert.doesNotMatch(await asked(quiet, "Hello."), /the note|<memory/);
	assert.ok(performance.now() - before < 8_000, "no wait for a memory that never comes");
	assert.match(await asked(await session(project, ["Hello."]), "Hello."), /the note/);
});

it("brings notes into another place's memory only as its Admin", async () => {
	const note = "---\nname: old\nmodified: 2025-01-01\n---\nAn old note.";
	const code = `return await tools.vojtech__memory__memory__run({ workspace: ${JSON.stringify(place)},
		command: "create", path: "/memories/old.md", file_text: ${JSON.stringify(note)} }).catch((error) => String(error));`;
	const one = await session(project, [
		callAnswer("codemode", { code }),
		"Tried.",
		callAnswer("codemode", { code }),
		"Done.",
	]);
	assert.match(await asked(one, "Tried."), /needs Admin there/);
	await asOwner(async (ctx) => {
		const share = withTicks(await ctx.get(Workspace, { workspace: place }), "share")!;
		await share.setRole({ party: { kind: "agent", session: one }, role: "admin" }, ctx);
	});
	assert.match(await asked(one, "Done."), /File created successfully at: \/memories\/old\.md/);
	await memoryOf(place, async (memory, ctx) => {
		assert.equal((await memory.readFile({ path: "/memories/old.md" }, ctx))!.text, note);
	});
});

it("keeps the index of a run as it began, and has the next run start from the new one", async () => {
	const insert = { command: "insert", path: INDEX, insert_line: 0, insert_text: "- the note" } as const;
	const one = await session(project, [call(insert), "Saved.", "Again."]);
	const indexes = (text: string) => text.match(/<memory_index>/g)?.length;
	assert.equal(indexes(await asked(one, "Saved.")), 1);
	const again = await asked(one, "Again.");
	assert.equal(indexes(again), 2);
	assert.match(again, /<memory_index>\\n- the note\\n/);
});

it("reaches a subagent as well", async () => {
	const insert = { command: "insert", path: INDEX, insert_line: 0, insert_text: "- the note" } as const;
	await asked(await session(project, [call(insert), "Saved."]), "Saved.");
	// The subagent answers by the same script from its start: its own spawn is refused, then "Done.".
	const code = 'return await tools.pi__subagents__tools__spawn({ name: "helper", task: "Help.", wait: true });';
	const one = await session(project, [callAnswer("codemode", { code }), "Done."]);
	const key = /"subject":\{"conversation":"(\w+)"/.exec(await asked(one, "Done."))![1]!;
	const helper = await asOwner(async (ctx) => {
		const held = await ctx.get(AgentConversation, { session: one, conversation: ids.conversation(key) });
		return JSON.stringify(await until(withTicks(held, "read")!.view, (view) => view !== null, ctx));
	});
	assert.match(helper, /Help\./);
	assert.match(helper, /<memory_index>\\n- the note\\n/);
	assert.match(helper, /<memory>/);
});

it("takes Pi's own memory for Pi's own sessions only, and makes a deleted one anew", async () => {
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const insert = { command: "insert", path: INDEX, insert_line: 0, insert_text: "- of Pi" } as const;
	await asked(await session(pi, [call(insert), "Saved."]), "Saved.");
	assert.match(await asked(await session(pi, ["Hello."]), "Hello."), /- of Pi/);
	assert.doesNotMatch(await asked(await session(project, ["Hello."]), "Hello."), /- of Pi/);
	const memory = await asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: pi, kind: MemoryKind.name, from: "" });
		return (await until(things.list, (list) => list.rows.length > 0, within("Pi's memory", ctx))).rows[0]!.thing;
	});
	await t.host.root(async (ctx) => (await ctx.get(Things, {})).remove({ thing: memory }, ctx), context);
	assert.match(await asked(await session(pi, ["Hello."]), "Hello."), /nothing is remembered yet/);
});

/** The model's call of the memory tool. */
function call(args: Record<string, string | number>): string {
	return callAnswer("memory", args);
}

/** A session in `workspace` whose model answers `script` in order. */
async function session(workspace: WorkspaceId, script: string[]): Promise<SessionId> {
	const provider = await testModelProvider(t, { workspace, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return t.host.root(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const at = { workspace, name: "Errands", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, at, ctx)).workspace);
	}, context);
}

/** Sends the owner's input to `session`, waits until its agent said `text`; everything its conversation holds. */
function asked(session: SessionId, text: string): Promise<string> {
	return asOwner(async (ctx) => {
		const main = await mainOf(session, ctx);
		await withTicks(main, "send")!.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
		const has = (view: ConversationView | null) =>
			view?.entries.some((entry) => entry.kind === "pi.assistant" && JSON.stringify(entry).includes(text)) ?? false;
		const view = await until(
			withTicks(main, "read")!.view,
			(view) => has(view as ConversationView | null),
			within(text, ctx),
		);
		return JSON.stringify(view);
	});
}

/** `session`'s main conversation, as the caller of `ctx` holds it. */
async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

/** The memory as its owner holds it: every member granted. */
type Memory = Required<Awaited<ReturnType<typeof heldMemory>>>;

/** Runs `fn` on the one memory living in `workspace`, as the owner. */
function memoryOf<T>(
	workspace: WorkspaceId,
	fn: (memory: Memory, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	return asOwner(async (ctx) => fn((await heldMemory(workspace, ctx)) as Memory, ctx));
}

async function heldMemory(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace, kind: MemoryKind.name, from: "" });
	const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the memory's row", ctx));
	const own = rows.filter((row) => row.from === null);
	assert.equal(own.length, 1);
	return ctx.get(MemoryKind.contract, { workspace, thing: idOf(MemoryKind, own[0]!)! });
}

async function asOwner<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(owner, context)).root(fn, context);
}
