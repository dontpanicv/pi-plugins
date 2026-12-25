// Pictures of the look on a Pi of its own (an isolated test server and a headless Chromium), to see a change without
// touching a running Pi. `npm run preview` writes them; `GLASS=off` pictures Pi Roam's own look to compare.
//
//   CHROMIUM_BIN=<a Chromium> [GLASS=off] [ONLY=session-light] npm run preview [-- <folder>]
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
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
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = process.argv[2] ?? join(tmpdir(), "glass-shots");
const PREFIX = process.env.GLASS === "off" ? "default-" : "";
const ONLY = process.env.ONLY;

const DESKTOP = { width: 1440, height: 900, phone: false } as const;
const PHONE = { width: 390, height: 844, phone: true } as const;

const ANSWER = `Both changes are live.

- Separators now appear only between two inactive, unhovered tabs.
- The outer toolbar now matches the chat history exactly, leaving the inner tab bar as the distinct element. See \`web.ts\`.

\`\`\`ts
export const look = { panel: "inset", tabs: "pill" } as const;
\`\`\`

| Page | Light | Dark |
| --- | --- | --- |
| Session | done | done |
| Settings | done | open |

Verified in light and dark, on [desktop](https://example.com) and mobile.`;

const plugin = await pluginCopy();
const parent = await mkdtemp(join(tmpdir(), "glass-project-"));
const folder = ids.folder(join(parent, "pi-roam-redesign"));
await mkdir(join(folder, "src"), { recursive: true });
for (const file of ["README.md", "package.json", "tokens.css", "web.ts"]) await writeFile(join(folder, file), "\n");
let page: OpenedPage | undefined;
try {
	page = await openPage(
		{
			plugins: [...(PREFIX === "" ? [plugin.dir] : []), TEST_MODEL_PROVIDER],
			as: owner,
			viewport: DESKTOP,
			allowWarnings: "pictures only",
		},
		context,
	);
	await mkdir(OUT, { recursive: true });
	await pictures(page);
	if (page.browser.errors.length > 0) console.error("The page's errors:\n", page.browser.errors.join("\n"));
} finally {
	await page?.close(context);
	await plugin.remove();
	await rm(parent, { recursive: true, force: true });
}

/** Seeds projects and sessions, then pictures each screen in both schemes. */
async function pictures(page: OpenedPage): Promise<void> {
	const { pi, home, session } = await seed(page);
	const { browser } = page;
	const app = "?app=pi.coding.app";
	const at = `/w/${pi}/${home}/${session}`;
	const files = `${at}/-/~side/pi.files.pane${app}`;
	const tab = "[data-pane-tab]";
	const field = "[data-composer-field]";
	for (const scheme of ["light", "dark"] as const) {
		await browser.colorScheme(scheme);
		await browser.size(DESKTOP);
		await shot(`session-${scheme}`, at + app, tab);
		await shot(`scrolled-${scheme}`, at + app, tab, () => scroll(-260));
		await shot(`typed-${scheme}`, at + app, tab, async () => {
			// A draft stays from the first scheme's picture.
			if ((await browser.text(`${field} [role="textbox"]`)) === "")
				await browser.type(`${field} [role="textbox"]`, "Make the composer a sheet of glass");
			await browser.click("[data-providers-model-trigger]");
		});
		await shot(`files-${scheme}`, files, tab);
		await shot(`tabs-${scheme}`, files, tab, async () => {
			await browser.click(`[data-pane-body][data-pane^="side"]`);
			await browser.evaluate(`[...document.querySelectorAll("[data-coding-add]")].at(-1).click()`);
			await pause(400);
			await browser.evaluate(
				`[...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes("Changes"))?.click()`,
			);
			await pause(400);
			await browser.evaluate(`[...document.querySelectorAll("[data-coding-add]")].at(-1).click()`);
		});
		await shot(`menu-${scheme}`, at + app, tab, () => browser.click("[data-coding-add]"));
		await shot(`collapsed-${scheme}`, at + app, tab, async () => {
			await browser.click("[data-coding-rail-collapse]");
			await pause(500);
			await browser.screenshot(join(OUT, `${PREFIX}collapsed-${scheme}.png`));
			await browser.click("[data-coding-rail-collapse]");
		});
		// A desktop app's title bar over the page: its window buttons' room at the left (the host bridge's lengths).
		await shot(`shell-${scheme}`, at + app, tab, () =>
			browser.evaluate(`for (const [name, value] of Object.entries({ x: "88px", y: "0px", width: "calc(100% - 88px)", height: "40px" }))
				document.documentElement.style.setProperty("--titlebar-area-" + name, value)`),
		);
		await shot(`start-${scheme}`, `/w/${pi}/-/~new/${home}${app}`, field);
		await shot(`settings-${scheme}`, `/w/${pi}/-/~settings${app}`, "[data-coding-sidebar]");
		await shot(`me-${scheme}`, at + app, tab, () => browser.click("[data-account]"));
		await shot(`home-${scheme}`, "/", "#root *");
		await shot(`palette-${scheme}`, at + app, tab, () => browser.click("[data-command-menu-button]"));
		await browser.size(PHONE);
		await shot(`phone-${scheme}`, files, field.replace("composer-field", "coding-rail-open"));
		await shot(`drawer-${scheme}`, at + app, field, () => browser.click("[data-coding-rail-open]"));
		await shot(`phone-chat-${scheme}`, at + app, field, () => scroll(-200));
	}

	function scroll(by: number): Promise<void> {
		return browser.evaluate(`document.querySelector("[data-transcript-scroller]").scrollBy(0, ${by})`);
	}

	async function shot(name: string, path: string, shown: string, act?: () => Promise<void>): Promise<void> {
		if (ONLY !== undefined && !new RegExp(ONLY).test(name)) return;
		await page.open(path);
		await browser.wait(`document.querySelector(${JSON.stringify(shown)}) !== null`);
		await pause(900);
		await act?.();
		await pause(act === undefined ? 0 : 500);
		if (!name.startsWith("collapsed")) await browser.screenshot(join(OUT, `${PREFIX}${name}.png`));
		if (process.env.DOM !== undefined)
			await writeFile(
				join(OUT, `${name}.html`),
				await browser.evaluate<string>("document.documentElement.outerHTML"),
			);
		console.log(join(OUT, `${PREFIX}${name}.png`));
	}
}

function pause(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Two projects, a few sessions, one with a run and a whole answer. */
async function seed({ server, as }: OpenedPage) {
	const by = { kind: "person", person: as.person } as const;
	const made = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const project = async (name: string) =>
			(await makeWorkspace(things, Project, { workspace: pi, name, input: { folder }, by }, ctx)).workspace;
		return { pi, home: await project("Pi Roam redesign"), other: await project("home-manager") };
	}, context);
	const script = [callAnswer("bash", { command: "echo 'Checked 148 files in 212ms. No fixes applied.'" }), ANSWER];
	const provider = await testModelProvider(server, { workspace: made.pi, by: as, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const start = (workspace: WorkspaceId, name: string) =>
		server.host.root(async (ctx) => {
			const at = { workspace, name, input: { model }, by };
			return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, at, ctx)).workspace);
		}, context);
	await start(made.pi, "How could I let others access this");
	await start(made.pi, "Explain the post in this picture");
	await start(made.other, "Flake update");
	const session = await start(made.home, "The UI of Pi Roam is hard to scan");
	await start(made.home, "Tab separators");
	const say = (text: string) =>
		asOwner(async (ctx) => {
			const feed = withTicks(await mainOf(session, ctx), "send")!;
			await feed.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
		});
	await say("Outer bar background could be made into the same as chat history I think");
	await answered(1);
	await say("And the separators between the tabs?");
	await answered(2);
	return { ...made, session };

	/** Waits for the `count`th whole answer. */
	function answered(count: number): Promise<void> {
		return asOwner(async (ctx) => {
			const read = withTicks(await mainOf(session, ctx), "read")!;
			const seen = (view: ConversationView | null) =>
				JSON.stringify(view?.entries ?? []).split("Verified in light").length;
			await until(read.view, (view) => seen(view as ConversationView | null) > count, within("the answer", ctx));
		});
	}

	async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
		return ctx.get(AgentConversation, { session, conversation: main });
	}

	async function asOwner<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
		return (await server.client(as, context)).root(fn, context);
	}
}

/** The plugin's own files in a folder of their own: a test server refuses a folder whose `node_modules` holds Pi Roam. */
async function pluginCopy() {
	const parent = await mkdtemp(join(tmpdir(), "glass-copy-"));
	const dir = join(parent, basename(ROOT));
	const left = new Set(["node_modules", "test", ".git", "docs"]);
	await cp(ROOT, dir, { recursive: true, filter: (path) => path === ROOT || !left.has(basename(path)) });
	return { dir, remove: () => rm(parent, { recursive: true, force: true }) };
}
