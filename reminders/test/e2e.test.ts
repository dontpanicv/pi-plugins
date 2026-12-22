// The reminders on a real server with real session workers and the test model: a set reminder comes back to the agent as
// an input that starts a turn, also when it came due while the server was down; a cancelled one doesn't.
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
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
let home: WorkspaceId;

beforeEach(async () => {
	folder = ids.folder(await mkdtemp(join(tmpdir(), "reminders-e2e-")));
	plugin = await pluginCopy();
	t = await testServer({ plugins: [plugin.dir, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	home = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const at = { workspace: await things.pi({}, ctx), name: "Home", input: { folder }, by };
		return (await makeWorkspace(things, Project, at, ctx)).workspace;
	}, context);
});

afterEach(async () => {
	await t?.close(context);
	await plugin.remove();
	await rm(folder, { recursive: true, force: true });
});

it("wakes the agent with its note", async () => {
	const session = await sessionRunning(
		'return await tools.vojtech__reminders__tools__set({ minutes: 0.02, note: "Check the deploy." });',
		["Set.", "Woke up."],
	);
	await send(session);
	const view = await said(session, "Woke up.");
	assert.match(textIn(view), /The reminder you set for [\dT:+-]+ is due\. Your note:\\n\\nCheck the deploy\./);
});

it("delivers one that came due while the server was down", async () => {
	const session = await sessionRunning(
		'return await tools.vojtech__reminders__tools__set({ minutes: 0.05, note: "After the restart." });',
		["Set.", "Woke up."],
	);
	await send(session);
	await said(session, "Set.");
	t = await t.restart(context);
	assert.match(textIn(await said(session, "Woke up.")), /After the restart\./);
});

it("lists and cancels, and refuses a time in the past", async () => {
	const session = await sessionRunning(
		`const set = tools.vojtech__reminders__tools__set;
		const a = await set({ minutes: 60, note: "A" });
		await set({ minutes: 30, note: "B" });
		const { cancelled } = await tools.vojtech__reminders__tools__cancel({ reminder: a.reminder });
		const left = (await tools.vojtech__reminders__tools__list({})).map(({ note }) => note);
		const past = await set({ at: "2020-01-01T00:00", note: "C" }).catch((error) => String(error));
		return "cancelled " + cancelled + "; left " + left + "; " + past;`,
		["Done."],
	);
	await send(session);
	const text = textIn(await said(session, "Done."));
	assert.match(text, /cancelled true; left B; .*is in the past/);
});

/** A session in Home whose model runs `code` in a script, then answers `then` in order. */
async function sessionRunning(code: string, then: string[]): Promise<SessionId> {
	const script = [callAnswer("codemode", { code }), ...then];
	const provider = await testModelProvider(t, { workspace: home, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return t.host.root(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const at = { workspace: home, name: "Errands", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, at, ctx)).workspace);
	}, context);
}

/** Sends the owner's input to `session`. */
function send(session: SessionId) {
	return asOwner(async (ctx) => {
		const feed = withTicks(await mainOf(session, ctx), "send")!;
		await feed.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
}

/** Waits until the agent said `text` in `session`'s main conversation; the conversation then. */
function said(session: SessionId, text: string): Promise<ConversationView> {
	return asOwner(async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		const has = (view: ConversationView | null) =>
			view?.entries.some((entry) => entry.kind === "pi.assistant" && JSON.stringify(entry).includes(text)) ?? false;
		return (await until(read.view, (view) => has(view as ConversationView | null), within(text, ctx))) as never;
	});
}

/** Everything the conversation's entries hold, as JSON text. */
function textIn(view: ConversationView): string {
	return JSON.stringify(view.entries);
}

/** `session`'s main conversation, as the caller of `ctx` holds it. */
async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

async function asOwner<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(owner, context)).root(fn, context);
}
