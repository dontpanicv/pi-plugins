// Projects on a real server with real session workers and the test model: the coordinator starts a thread in its own
// worktree and hears of its end, once; a person starts a suggestion; a pause holds everything; a message reaches
// another project only once its owner allowed it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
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
import { CoordinatedProject, type CoordinatorId, CoordinatorKind } from "../contract.ts";
import { Engine } from "../engine.ts";
import { ProjectsStore } from "../store.ts";
import { pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let root: string;
let folder: string;
let owner: PagePerson;
let pi: WorkspaceId;
const HOME = process.env.HOME;

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "projects-e2e-")));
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
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
});

afterEach(async () => {
	await t?.close(context);
	await plugin.remove();
	process.env.HOME = HOME;
	await rm(root, { recursive: true, force: true, maxRetries: 5 });
});

it("starts a thread in its own worktree and hears of its end once, also over a restart", async () => {
	const worker = await modelAnswering("Worker", ["Fixed the login. https://github.com/a/b/pull/7"]);
	const brief = { title: "Fix login", task: "Fix the login bug in a.txt.", model: worker };
	const lead = await modelAnswering("Lead", [callAnswer("start_thread", brief), "Started it.", "The login is fixed."]);
	const project = await makeProject("Shop", lead, { goal: "A shop that works" });
	await send(project.conversation, "The login is broken.");
	const conversation = textIn(await said(project.conversation, "The login is fixed."));
	assert.match(conversation, /Thread \\*"Fix login\\*" finished/);
	assert.match(conversation, /Fixed the login\. https:\/\/github\.com\/a\/b\/pull\/7/);
	assert.match(conversation, /You are the coordinator of a project/);

	const [thread, ...others] = await threadsOf(project, (rows) => rows.length > 0);
	assert.equal(others.length, 0);
	assert.equal(thread!.startedBy, "coordinator");
	assert.match(thread!.branch, /^thread\/fix-login-/);
	const work = textIn(await said(thread!.thread, "Fixed the login"));
	assert.match(work, /Fix the login bug in a\.txt\./);
	assert.match(work, /You are a thread of a project/);
	assert.match(work, /A shop that works/);
	assert.match(work, new RegExp(`${project.id}/worktrees/fix-login-`), "it works in its worktree");
	assert.doesNotMatch(work, /You are the coordinator/);

	assert.match(conversation, /finished \(thread:/);
	t = await t.restart(context);
	// A thing to wait on that comes after any second report would.
	await send(project.conversation, "Anything else?");
	const later = textIn(
		await conversationWhen(project.conversation, (view) => textIn(view).includes("Anything else?")),
	);
	assert.equal(later.split("finished (thread:").length - 1, conversation.split("finished (thread:").length - 1);
});

it("gives a thread no coordinator's tools", async () => {
	const sneaky = await modelAnswering("Worker", [callAnswer("start_thread", { title: "Mine", task: "x" }), "Tried."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "One", task: "x", model: sneaky }),
		"Started.",
		"Heard.",
	]);
	const project = await makeProject("Shop", lead);
	await send(project.conversation, "Go.");
	await said(project.conversation, "Heard.");
	assert.equal((await threadsOf(project, () => true)).length, 1);
});

it("lets a person start what the coordinator suggests", async () => {
	const lead = await modelAnswering("Lead", [
		callAnswer("suggest_threads", { threads: [{ title: "Docs", task: "Write the docs." }] }),
		"Suggested one.",
	]);
	const project = await makeProject("Shop", lead);
	await send(project.conversation, "Ideas?");
	await said(project.conversation, "Suggested one.");
	const { thread } = await asOwner(async (ctx) => {
		const thing = await ctx.get(CoordinatorKind.contract, { workspace: project.workspace, thing: project.id });
		const [suggestion] = await until(
			withTicks(thing, "read")!.suggestions,
			(all) => all.length > 0,
			within("it", ctx),
		);
		return withTicks(thing, "steer")!.startSuggestion({ suggestion: suggestion!.suggestion }, ctx);
	});
	const [row] = await threadsOf(project, (rows) => rows.length > 0);
	assert.deepEqual([row!.thread, row!.startedBy], [thread, "person"]);
	assert.match(textIn(await said(thread, "Suggested one.")), /Write the docs\./);
});

it("starts nothing while paused", async () => {
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "One", task: "x" }),
		"It is paused.",
	]);
	const project = await makeProject("Shop", lead);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(CoordinatorKind.contract, { workspace: project.workspace, thing: project.id });
		await withTicks(thing, "edit")!.setPaused({ paused: true }, ctx);
	});
	await send(project.conversation, "Go.");
	assert.match(textIn(await said(project.conversation, "It is paused.")), /this project is paused/);
	assert.equal((await threadsOf(project, () => true)).length, 0);
});

it("messages another project once its owner allowed it", async () => {
	const quiet = await modelAnswering("Quiet", ["Got it."]);
	const docs = await makeProject("Docs", quiet);
	const lead = await modelAnswering("Lead", [
		callAnswer("message_project", { project: docs.id, message: "The v2 endpoint is live." }),
		"Asked you.",
	]);
	const shop = await makeProject("Shop", lead);
	await send(shop.conversation, "Tell Docs that v2 is live.");
	assert.match(textIn(await said(shop.conversation, "Asked you.")), /The person was asked/);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(CoordinatorKind.contract, { workspace: shop.workspace, thing: shop.id });
		const message = { project: docs.id, message: "The v2 endpoint is live.", always: false };
		await withTicks(thing, "steer")!.allowMessage(message, ctx);
	});
	const got = textIn(await said(docs.conversation, "Got it."));
	assert.match(got, /coordinator of another project, \\*"Shop\\*"/);
	assert.match(got, /The v2 endpoint is live\./);
});

it("tells the coordinator that a person stopped a thread, and not that it did so itself", async () => {
	const slow = await modelAnswering("Worker", [callAnswer("bash", { command: "sleep 50" }), "Never said."]);
	const lead = await modelAnswering("Lead", [
		callAnswer("start_thread", { title: "Slow", task: "Wait.", model: slow }),
		"Started.",
		"Noted the stop.",
	]);
	const project = await makeProject("Shop", lead);
	await send(project.conversation, "Go.");
	const [row] = await threadsOf(project, (rows) => rows.length > 0);
	await conversationWhen(row!.thread, (view) => textIn(view).includes("sleep 50"));
	await asOwner(async (ctx) => {
		await withTicks(await mainOf(row!.thread, ctx), "stop")!.abort(ctx);
	});
	assert.match(textIn(await said(project.conversation, "Noted the stop.")), /A person stopped it/);
});

it("starts what is scheduled once it is due", async () => {
	const project = await makeProject("Shop", await modelAnswering("Lead", ["Checked."]));
	await t.host.root(async (ctx) => {
		const due = { title: "Check", task: "Check the dependencies.", time: "09:00", days: [], timezone: "UTC" };
		const store = await ctx.get(ProjectsStore, {});
		await store.schedule({ project: project.id, ...due, nextAt: epochNow() }, ctx);
		await (await ctx.get(Engine, {})).scheduled({}, ctx);
	}, context);
	const [row] = await threadsOf(project, (rows) => rows.length > 0);
	assert.equal(row!.startedBy, "schedule");
	assert.match(textIn(await said(row!.thread, "Checked.")), /Check the dependencies\./);
	await asOwner(async (ctx) => {
		const thing = await ctx.get(CoordinatorKind.contract, { workspace: project.workspace, thing: project.id });
		const [next] = await until(withTicks(thing, "read")!.schedules, (all) => all.length > 0, within("it", ctx));
		assert.ok(next!.nextAt > Date.now(), "it runs again");
	});
});

it("takes a first turn by itself where asked to", async () => {
	const lead = await modelAnswering("Lead", ["Welcome."]);
	const project = await makeProject("Shop", lead, { explore: true });
	assert.match(textIn(await said(project.conversation, "Welcome.")), /This project was just made/);
});

/** A model whose conversations each answer with `script` in order. */
async function modelAnswering(name: string, script: string[]): Promise<ModelChoice> {
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name }, context);
	return { provider, model: ids.model("faux-1"), thinking: "off" };
}

type Made = { readonly workspace: WorkspaceId; readonly id: CoordinatorId; readonly conversation: SessionId };

/** A project the owner makes, once its conversation is there. */
async function makeProject(
	name: string,
	model: ModelChoice,
	input: { goal?: string; explore?: boolean } = {},
): Promise<Made> {
	return asOwner(async (ctx) => {
		const at = withTicks(await ctx.get(Workspace, { workspace: pi }), "make")!;
		const { workspace } = await at.makeWorkspace(
			{ kind: CoordinatedProject.name, name, input: { folder, model, explore: false, ...input } },
			ctx,
		);
		const things = await ctx.get(ThingsList, { workspace, kind: CoordinatorKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the coordinator", ctx))).rows;
		const id = idOf(CoordinatorKind, row!)!;
		const thing = withTicks(await ctx.get(CoordinatorKind.contract, { workspace, thing: id }), "read")!;
		const conversation = await until(thing.conversation, (one) => one !== null, within("the conversation", ctx));
		return { workspace, id, conversation: conversation! };
	});
}

/** The threads `project` keeps, once they are as asked. */
async function threadsOf(project: Made, ready: (rows: readonly { thread: SessionId }[]) => boolean) {
	return asOwner(async (ctx) => {
		const thing = await ctx.get(CoordinatorKind.contract, { workspace: project.workspace, thing: project.id });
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
