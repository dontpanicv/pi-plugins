// Projects on a real server with real session workers and the test model: the coordinator starts a thread in its own
// worktree and hears of its end, once; a person starts a suggestion; a pause holds everything; a message reaches
// another space only once its owner allowed it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	idOf,
	type PiRoamPrincipal,
	Request,
	type RequestId,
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
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { type SpaceId, SpaceKind, Spaces, type Thread } from "../contract.ts";
import { Engine } from "../engine.ts";
import { SpacesStore } from "../store.ts";
import { pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let root: string;
let folder: string;
let owner: PagePerson;
let pi: WorkspaceId;
let home: WorkspaceId;
const HOME = process.env.HOME;

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "spaces-e2e-")));
	// Worktrees and files go below the home folder.
	process.env.HOME = root;
	folder = join(root, "repo");
	const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
	git("init", "-q", "-b", "main", folder);
	await writeFile(join(folder, "a.txt"), "one");
	git("-C", folder, "add", ".");
	git("-C", folder, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qm", "one");
	plugin = await pluginCopy();
	t = await testServer({ plugins: [plugin.dir, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	({ pi, home } = await t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const at = { workspace: await things.pi({}, ctx), name: "Webshop", input: { folder: ids.folder(folder) }, by };
		return { pi: at.workspace, home: (await makeWorkspace(things, Project, at, ctx)).workspace };
	}, context));
});

afterEach(async () => {
	await t?.close(context);
	await plugin.remove();
	process.env.HOME = HOME;
	await rm(root, { recursive: true, force: true, maxRetries: 5 });
});

it("starts a thread in its own worktree and hears of its end once, also over a restart", async () => {
	const worker = await modelAnswering("Worker", ["Fixed the login. https://github.com/a/b/pull/7"]);
	const brief = {
		title: "Fix login",
		task: "Fix the login bug in a.txt.",
		model: worker,
		next: "Tell them it is fixed.",
	};
	const lead = await modelAnswering("Lead", [callAnswer("start_thread", brief), "Started it.", "The login is fixed."]);
	const space = await makeSpace("Shop", lead);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: space.session, thing: space.id });
		await withTicks(thing, "edit")!.setGoal({ goal: "A shop that works" }, ctx);
	});
	await send(space.session, "The login is broken.");
	const conversation = textIn(await said(space.session, "The login is fixed."));
	assert.match(conversation, /Thread \\*"Fix login\\*" finished/);
	assert.match(conversation, /Fixed the login\. https:\/\/github\.com\/a\/b\/pull\/7/);
	assert.match(conversation, /This session is a Space/);

	const [thread, ...others] = await threadsOf(space, (rows) => rows.length > 0);
	assert.equal(others.length, 0);
	assert.equal(thread!.startedBy, "space");
	assert.match(thread!.branch, /^thread\/fix-login-/);
	const work = textIn(await said(thread!.thread, "Fixed the login"));
	assert.match(work, /Fix the login bug in a\.txt\./);
	assert.match(work, /You are a thread of a Space/);
	assert.match(work, /A shop that works/);
	assert.match(work, new RegExp(`${space.id}/worktrees/fix-login-`), "it works in its worktree");
	assert.doesNotMatch(work, /This session is a Space/);

	assert.match(conversation, /finished \(thread:/);
	t = await t.restart(context);
	// A thing to wait on that comes after any second report would.
	await send(space.session, "Anything else?");
	const later = textIn(await conversationWhen(space.session, (view) => textIn(view).includes("Anything else?")));
	assert.equal(later.split("finished (thread:").length - 1, conversation.split("finished (thread:").length - 1);
});

it("gives a thread no coordinator's tools", async () => {
	const sneaky = await modelAnswering("Worker", [callAnswer("start_thread", { title: "Mine", task: "x" }), "Tried."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "One", task: "x", model: sneaky, next: "Say so." }),
		"Started.",
		"Heard.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	await said(space.session, "Heard.");
	assert.equal((await threadsOf(space, () => true)).length, 1);
});

it("lets a person start what the coordinator suggests", async () => {
	const lead = await modelAnswering("Lead", [
		callAnswer("suggest_threads", { threads: [{ title: "Docs", task: "Write the docs." }] }),
		"Suggested one.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Ideas?");
	await said(space.session, "Suggested one.");
	const { thread } = await asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: space.session, thing: space.id });
		const [suggestion] = await until(
			withTicks(thing, "read")!.suggestions,
			(all) => all.length > 0,
			within("it", ctx),
		);
		return withTicks(thing, "steer")!.startSuggestion({ suggestion: suggestion!.suggestion }, ctx);
	});
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	assert.deepEqual([row!.thread, row!.startedBy], [thread, "person"]);
	assert.match(textIn(await said(thread, "Suggested one.")), /Write the docs\./);
});

it("starts nothing while paused", async () => {
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "One", task: "x" }),
		"It is paused.",
	]);
	const space = await makeSpace("Shop", lead);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: space.session, thing: space.id });
		await withTicks(thing, "edit")!.setPaused({ paused: true }, ctx);
	});
	await send(space.session, "Go.");
	assert.match(textIn(await said(space.session, "It is paused.")), /this Space is paused/);
	assert.equal((await threadsOf(space, () => true)).length, 0);
});

it("messages another space once its owner allowed it", async () => {
	const quiet = await modelAnswering("Quiet", ["Got it."]);
	const docs = await makeSpace("Docs", quiet);
	const lead = await modelAnswering("Lead", [
		callAnswer("message_space", { space: docs.id, message: "The v2 endpoint is live." }),
		"Asked you.",
	]);
	const shop = await makeSpace("Shop", lead);
	await send(shop.session, "Tell Docs that v2 is live.");
	assert.match(textIn(await said(shop.session, "Asked you.")), /The person was asked/);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: shop.session, thing: shop.id });
		const message = { space: docs.id, message: "The v2 endpoint is live.", always: false };
		await withTicks(thing, "steer")!.allowMessage(message, ctx);
	});
	const got = textIn(await said(docs.session, "Got it."));
	assert.match(got, /message from another Space, \\*"Shop\\*"/);
	assert.match(got, /The v2 endpoint is live\./);
});

it("shows that a person stopped a thread, and leaves it at that", async () => {
	const slow = await modelAnswering("Worker", [callAnswer("bash", { command: "sleep 50" }), "Never said."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "Slow", task: "Wait.", model: slow, next: "Say so." }),
		"Started.",
		"Woken.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	await conversationWhen(row!.thread, (view) => textIn(view).includes("sleep 50"));
	await asOwner(async (ctx) => {
		await withTicks(await mainOf(row!.thread, ctx), "stop")!.abort(ctx);
	});
	const view = await conversationWhen(space.session, (now) => textIn(now).includes("A person stopped it"));
	assert.doesNotMatch(textIn(view), /Woken\./);
});

it("only shows a report it has no step after, and reads it at its next run", async () => {
	const worker = await modelAnswering("Worker", ["The answer is 42."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "Ask", task: "x", model: worker }),
		"Started.",
		"As it says: 42.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	await conversationWhen(space.session, (now) => textIn(now).includes("The answer is 42."));
	// Long enough for a run it had started to answer.
	await new Promise((resolve) => setTimeout(resolve, 1500));
	assert.doesNotMatch(textIn(await conversationWhen(space.session, () => true)), /As it says/);
	await send(space.session, "What was it?");
	const view = await said(space.session, "As it says: 42.");
	const at = (text: string) => view.entries.findIndex((entry) => JSON.stringify(entry).includes(text));
	assert.ok(at("The answer is 42.") < at("What was it?"), "the report stands before the question");
});

it("changes no files and runs no commands in a Space, whoever calls", async () => {
	const script = (file: string) => `return await tools.bash({ command: "touch ${join(folder, file)}" });`;
	const lead = await modelAnswering("Lead", [
		callAnswer("bash", { command: `touch ${join(folder, "direct")}` }),
		callAnswer("write", { path: join(folder, "written"), content: "x" }),
		callAnswer("codemode", { code: script("scripted") }),
		callAnswer("codemode", {
			code: 'return await tools.pi__subagents__tools__spawn({ name: "sub", task: "Go.", once: true });',
		}),
		callAnswer("search_files", { pattern: "^on" }),
		"Looked.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	const text = textIn(await said(space.session, "Looked."));
	assert.ok(text.split("changes no files and runs no commands").length - 1 >= 3);
	assert.match(text, /a\.txt:1:one/);
	// The subagent answers with the same script: its bash and its script are refused too.
	assert.deepEqual((await readdir(folder)).sort(), [".git", "a.txt"]);
});

it("lets a read-only thread look at what isn't committed, and nothing else", async () => {
	await writeFile(join(folder, "b.txt"), "draft two");
	const worker = await modelAnswering("Worker", [
		callAnswer("search_files", { pattern: "two" }),
		callAnswer("bash", { command: `touch ${join(folder, "made")}` }),
		callAnswer("codemode", { code: `return await tools.write({ path: "${join(folder, "made")}", content: "x" });` }),
		callAnswer("git_read", { what: "log" }),
		"Reviewed.",
	]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "Review", task: "x", model: worker, readOnly: true }),
		"Started.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	assert.equal(row!.branch, "");
	const text = textIn(await said(row!.thread, "Reviewed."));
	assert.match(text, /You are read-only/);
	assert.match(text, /b\.txt:1:draft two/);
	assert.match(text, /T: one/);
	assert.ok(text.split("You are a read-only thread").length - 1 >= 2);
	assert.deepEqual((await readdir(folder)).sort(), [".git", "a.txt", "b.txt"]);
});

it("asks with options, and closes the question once the person writes instead", async () => {
	const questions = [
		{
			question: "Which port?",
			options: [
				{ label: "80", recommended: true },
				{ label: "81", recommended: false },
			],
		},
	];
	const lead = await modelAnswering("Lead", [callAnswer("ask_person", { questions }), "Your call.", "81 then."]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Set the port.");
	await said(space.session, "Your call.");
	const view = await conversationWhen(space.session, (now) =>
		now.entries.some((entry) => entry.kind === "pi.things.request"),
	);
	const { request } = view.entries.find((entry) => entry.kind === "pi.things.request")!.data as { request: RequestId };
	const outcomeNow = () =>
		asOwner(async (ctx) => (await (await ctx.get(Request, { request })).read!({}, ctx)).outcome);
	assert.equal((await outcomeNow()) ?? null, null);
	await send(space.session, "81, please.");
	await said(space.session, "81 then.");
	for (let tries = 0; (await outcomeNow()) == null; tries++) {
		assert.ok(tries < 50, "the question closes");
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
});

it("waits with a thread's report until the question it ended on is answered", async () => {
	const ask = 'return await tools.pi__things__workspace__ask({ question: "Which port?", choices: ["80", "81"] });';
	const asks = await modelAnswering("Worker", [callAnswer("codemode", { code: ask }), "I asked.", "Port 80 it is."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "Port", task: "Set the port.", model: asks, next: "Say so." }),
		"Started.",
		"Heard.",
	]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	const [row] = await threadsOf(space, (rows) => rows[0]?.asking === true && rows[0].run === "idle");
	await said(row!.thread, "I asked.");
	// Two looks at least pass: a report would be on its way by then.
	await new Promise((resolve) => setTimeout(resolve, 1500));
	assert.doesNotMatch(textIn(await conversationWhen(space.session, () => true)), /finished \(thread:/);
	const view = await conversationWhen(row!.thread, () => true);
	const asked = view.entries.find((entry) => entry.kind === "pi.things.request")!.data as { request: RequestId };
	await asOwner(async (ctx) =>
		(await ctx.get(Request, { request: asked.request })).answer!({ answer: { text: "80" } }, ctx),
	);
	assert.match(textIn(await said(space.session, "Heard.")), /Port 80 it is\./);
});

it("starts nothing for an owner who may no longer work there", async () => {
	const ann = await person(t, { name: "Ann", in: [home], role: "editor" }, context);
	const lead = await modelAnswering("Lead", [callAnswer("start_thread", { title: "One", task: "x" }), "Refused."]);
	const session = await sessionAt(home, "Hers", lead);
	await (await t.client(ann, context)).root(
		async (ctx) => (await ctx.get(Spaces, {})).open({ session }, ctx),
		context,
	);
	await asOwner(async (ctx) => {
		const share = withTicks(await ctx.get(Workspace, { workspace: home }), "share")!;
		await share.setRole({ party: { kind: "person", person: ann.person }, role: "viewer" }, ctx);
	});
	await send(session, "Go.");
	assert.match(textIn(await said(session, "Refused.")), /may no longer start sessions here/);
});

it("starts what is scheduled once it is due", async () => {
	const space = await makeSpace("Shop", await modelAnswering("Lead", ["Checked."]));
	await t.host.root(async (ctx) => {
		const due = { title: "Check", task: "Check the dependencies.", time: "09:00", days: [], timezone: "UTC" };
		const store = await ctx.get(SpacesStore, {});
		await store.schedule({ space: space.id, ...due, nextAt: epochNow() }, ctx);
		await (await ctx.get(Engine, {})).scheduled({}, ctx);
	}, context);
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	assert.equal(row!.startedBy, "schedule");
	assert.match(textIn(await said(row!.thread, "Checked.")), /Check the dependencies\./);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: space.session, thing: space.id });
		const [next] = await until(withTicks(thing, "read")!.schedules, (all) => all.length > 0, within("it", ctx));
		assert.ok(next!.nextAt > Date.now(), "it runs again");
	});
});

it("leaves the project's other sessions alone, and starts its threads beside itself", async () => {
	const lead = await modelAnswering("Lead", [callAnswer("start_thread", { title: "One", task: "x" }), "Heard."]);
	const plain = await sessionAt(home, "Plain", await modelAnswering("Plain", ["Just a session."]));
	const space = await makeSpace("Shop", lead);
	await send(plain, "Hello.");
	assert.doesNotMatch(textIn(await said(plain, "Just a session.")), /Space/);
	await send(space.session, "Go.");
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	assert.equal(await parentOf(row!.thread), home);
	assert.deepEqual(
		(await threadsOf(space, () => true)).map((one) => one.title),
		["One"],
	);
});

it("makes no Space of a thread, nor for a person who can't edit the session", async () => {
	const lead = await modelAnswering("Lead", [callAnswer("start_thread", { title: "One", task: "x" }), "Heard."]);
	const space = await makeSpace("Shop", lead);
	await send(space.session, "Go.");
	const [row] = await threadsOf(space, (rows) => rows.length > 0);
	await assert.rejects(turnedInto(row!.thread), /no Space of its own/);
	const ann = await person(t, { name: "Ann", in: [home], role: "participant" }, context);
	const plain = await sessionAt(home, "Plain", lead);
	const asked = (await t.client(ann, context)).root(
		async (ctx) => (await ctx.get(Spaces, {})).open({ session: plain }, ctx),
		context,
	);
	await assert.rejects(asked, /needs Editor/);
});

/** A model whose conversations each answer with `script` in order. */
async function modelAnswering(name: string, script: string[]): Promise<ModelChoice> {
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name }, context);
	return { provider, model: ids.model("faux-1"), thinking: "off" };
}

type Made = { readonly session: SessionId; readonly id: SpaceId };

/** A session the owner makes at `place`. */
function sessionAt(place: WorkspaceId, name: string, model: ModelChoice): Promise<SessionId> {
	return asOwner(async (ctx) => {
		const at = withTicks(await ctx.get(Workspace, { workspace: place }), "make")!;
		return sessionOf(
			(await at.makeWorkspace({ kind: SessionWorkspace.name, name, input: { model } }, ctx)).workspace,
		);
	});
}

function turnedInto(session: SessionId) {
	return asOwner(async (ctx) => (await ctx.get(Spaces, {})).open({ session }, ctx));
}

/** A Space in the project, as the start screen makes one: a session, then its Space. */
async function makeSpace(name: string, model: ModelChoice): Promise<Made> {
	const session = await sessionAt(home, name, model);
	await turnedInto(session);
	return asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: SpaceKind.name, from: "" });
		const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the Space", ctx));
		return { session, id: idOf(SpaceKind, rows[0]!)! };
	});
}

function parentOf(session: SessionId) {
	return asOwner(
		async (ctx) => (await until((await ctx.get(Workspace, { workspace: session })).info, () => true, ctx)).parent,
	);
}

/** The threads `space` keeps, once they are as asked. */
async function threadsOf(space: Made, ready: (rows: readonly Thread[]) => boolean) {
	return asOwner(async (ctx) => {
		const thing = await ctx.get(SpaceKind.contract, { workspace: space.session, thing: space.id });
		return until(withTicks(thing, "read")!.threads, ready, within("the threads", ctx));
	});
}

function send(session: SessionId, text: string) {
	return asOwner(async (ctx) => {
		const feed = withTicks(await mainOf(session, ctx), "send")!;
		await feed.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
}

/** Waits until the agent said `text` in `session`'s main conversation; the conversation then. */
function said(session: SessionId, text: string): Promise<ConversationView> {
	return conversationWhen(session, (view) =>
		view.entries.some((entry) => entry.kind === "pi.assistant" && JSON.stringify(entry).includes(text)),
	);
}

/** `session`'s main conversation once it is as asked. */
function conversationWhen(session: SessionId, ready: (view: ConversationView) => boolean): Promise<ConversationView> {
	return asOwner(async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		const has = (view: unknown) => view !== null && ready(view as ConversationView);
		return (await until(read.view, has, within(`${session}'s conversation`, ctx))) as never;
	});
}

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
