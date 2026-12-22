// The credentials on a real server with real session workers and the test model: what a person saves in the form reaches
// a command's environment and nothing else: not the transcript, not a file of the server; it goes when it is forgotten
// or its time is up, and no other session has it.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	epochNow,
	type FolderPath,
	idOf,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	RequestInbox,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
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
import { CredentialForm } from "../own.ts";
import { CredentialsStore } from "../store.ts";
import { pluginCopy } from "./plugin-copy.ts";

let plugin: Awaited<ReturnType<typeof pluginCopy>>;
let t: TestServer;
let folder: FolderPath;
let owner: PagePerson;
let home: WorkspaceId;

beforeEach(async () => {
	folder = ids.folder(await mkdtemp(join(tmpdir(), "credentials-e2e-")));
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

/** What the person types. */
const SECRET = "tok_9f8e7d6c5b4a-Zz";

const ASK = `return await tools.vojtech__credentials__tools__ask({
	fields: [{ name: "API_USER", label: "User", plain: true }, { name: "API_TOKEN", label: "API token" }],
	why: "To call the API.",
});`;

/** Uses the one credential kept, every way a value could come back, then forgets it. */
const USE = `const { list, run, forget } = Object.fromEntries(["list", "run", "forget"].map((verb) =>
	[verb, tools["vojtech__credentials__tools__" + verb]]));
const [{ credential, variables }] = await list({});
const credentials = [credential];
const out = [variables.join("+")];
const say = async (command) => out.push((await run({ credentials, command })).output.trim());
await say('printf %s "$API_TOKEN" > token.txt; echo "user $API_USER token $API_TOKEN"');
await say('printf %s "$API_USER:$API_TOKEN" | base64');
await say('printf %s "\${API_TOKEN:0:8}"; sleep 0.3; printf %s "\${API_TOKEN:8}"');
out.push((await tools.bash({ command: "cat token.txt; env | grep -c API_TOKEN || true" })).output.trim());
out.push(String((await run({ credentials, command: "echo oops $API_TOKEN >&2; exit 3" })).exitCode));
await forget({ credential });
out.push("left " + (await list({})).length);
out.push(await run({ credentials, command: "true" }).then(() => "ran", (error) => String(error)));
return out.join(" | ");`;

it("gives a saved credential to commands, and its value to nobody", async () => {
	const session = await sessionAnswering([script(ASK), "Asked.", script(USE), "Done."]);
	await send(session);
	const request = await asked();
	await said(session, "Asked.");
	await asOwner(async (ctx) => {
		const values = [
			{ name: "API_USER", value: "ann" },
			{ name: "API_TOKEN", value: SECRET },
		];
		await (await ctx.get(CredentialForm, {})).save({ request, values }, ctx);
	});
	assert.deepEqual(await filesWith(t.dataDir, SECRET), [], "no value in the server's files while it is kept");
	const text = textIn(await said(session, "Done."));
	assert.match(
		text,
		/API_USER\+API_TOKEN \| user ann token \[redacted\] \| \S*\[redacted\]\S* \| \[redacted\] \| \[redacted\]0 \| 3 /,
	);
	assert.match(text, /left 0 \| .*isn't kept here/);
	assert.equal(await readFile(join(folder, "token.txt"), "utf8"), SECRET, "the command had the real value");
	assert.ok(!text.includes(SECRET) && !text.includes("7d6c5b4a"), "no value in the transcript");
	assert.deepEqual(await filesWith(t.dataDir, SECRET), [], "nor after it was used");
});

it("keeps none after a decline, and tells the agent", async () => {
	const session = await sessionAnswering([script(ASK), "Asked.", "Without it then."]);
	await send(session);
	const request = await asked();
	// Else the decline steers the turn that asked, and the model has no third answer to give.
	await said(session, "Asked.");
	await asOwner(async (ctx) => (await ctx.get(Request, { request })).decline!({}, ctx));
	assert.match(textIn(await said(session, "Without it then.")), /declined/);
	await assert.rejects(
		asOwner(async (ctx) => {
			const values = [
				{ name: "API_USER", value: "ann" },
				{ name: "API_TOKEN", value: SECRET },
			];
			await (await ctx.get(CredentialForm, {})).save({ request, values }, ctx);
		}),
		/takes no answer/,
	);
});

it("deletes one when its time is up, and shows it to its session only", async () => {
	const [mine, other] = [await sessionAnswering(["Hi."]), await sessionAnswering(["Hi."])];
	await t.host.root(async (ctx) => {
		// A new server's vault is made a moment after its start.
		const vault = (await ctx.get(OneThing, { kind: FileVaultKind.name })).thing;
		await until(vault, (id) => id !== "", within("the vault", ctx));
		const store = await ctx.get(CredentialsStore, {});
		const kept = {
			credential: uuidv7() as RequestId,
			fields: [{ name: "PIN", label: "PIN" }],
			values: [{ name: "PIN", value: SECRET }],
		};
		await store.keep({ ...kept, session: mine, expiresAt: (epochNow() + 1500) as EpochMs }, ctx);
		assert.equal((await store.reveal({ session: mine }, ctx))[0]?.values[0]?.value, SECRET);
		assert.deepEqual(await store.reveal({ session: other }, ctx), []);
		await store.forget({ session: other, credential: kept.credential }, ctx);
		assert.equal((await store.list({ session: mine }, ctx)).length, 1);
		await new Promise((resolve) => setTimeout(resolve, 2000));
		assert.deepEqual(await store.list({ session: mine }, ctx), []);
	}, context);
});

/** A model's answer that runs `code` in a script. */
function script(code: string) {
	return callAnswer("codemode", { code });
}

/** The request the owner is asked to answer: waits for it in their Inbox. */
function asked(): Promise<RequestId> {
	return asOwner(async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			for (;;) {
				const revision = inbox.revision.value;
				const [row] = (await inbox.actionablePage({ limit: 10 }, ctx)).rows;
				if (row !== undefined) return row.request;
				await until(inbox.revision, (now) => now !== revision, within("the request", ctx));
			}
		} finally {
			await watching.stop();
		}
	});
}

/** The files under `dir` whose bytes hold `text`. */
async function filesWith(dir: string, text: string): Promise<string[]> {
	const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
	assert.ok(files.length > 0, "the server's files are there");
	const found: string[] = [];
	for (const file of files) {
		const path = join(file.parentPath, file.name);
		if ((await readFile(path)).includes(text)) found.push(path);
	}
	return found;
}

/** A session in Home whose model answers `script` in order. */
async function sessionAnswering(script: string[]): Promise<SessionId> {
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
