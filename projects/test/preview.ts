// Pictures of a project's page on a Pi of its own (an isolated test server and a headless Chromium), to see a change
// without touching a running Pi, and a walk through it: start a suggestion, open a thread, go back.
//
//   CHROMIUM_BIN=<a Chromium> npm run preview [-- <folder>]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	idOf,
	ThingsList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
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
import { CoordinatedProject, CoordinatorKind, type PullRequest } from "../contract.ts";
import { Engine } from "../engine.ts";
import { projectHome } from "../git.ts";
import { ProjectsStore } from "../store.ts";
import { pluginCopy } from "./plugin-copy.ts";

const OUT = process.argv[2] ?? join(tmpdir(), "projects-shots");
const DESKTOP = { width: 1440, height: 900, phone: false } as const;
const PHONE = { width: 390, height: 844, phone: true } as const;

const root = await realpath(await mkdtemp(join(tmpdir(), "projects-preview-")));
process.env.HOME = root;
const folder = join(root, "payments-api");
execFileSync("git", ["init", "-q", "-b", "main", folder]);
await writeFile(join(folder, "README.md"), "# Payments\n");
execFileSync("git", ["-C", folder, "add", "."]);
execFileSync("git", ["-C", folder, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qm", "one"]);
const plugin = await pluginCopy();
let page: OpenedPage | undefined;
try {
	page = await openPage(
		{ plugins: [plugin.dir, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, allowWarnings: "pictures only" },
		context,
	);
	await mkdir(OUT, { recursive: true });
	await walk(page);
	assert.deepEqual(page.browser.errors, []);
} finally {
	await page?.close(context);
	await plugin.remove();
	await rm(root, { recursive: true, force: true, maxRetries: 5 });
}

async function walk(page: OpenedPage): Promise<void> {
	const { browser } = page;
	const { at } = await seed(page);
	const app = "?app=pi.coding.app";
	const shot = async (name: string) => {
		await pause(700);
		await browser.screenshot(join(OUT, `${name}.png`));
		console.log(join(OUT, `${name}.png`));
	};
	const shown = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
	const tab = (name: string) =>
		browser.evaluate(
			`[...document.querySelectorAll('[role="tab"]')].find((one) => one.textContent === "${name}").click()`,
		);
	for (const scheme of ["light", "dark"] as const) {
		await browser.colorScheme(scheme);
		await browser.size(DESKTOP);
		await page.open(at + app);
		await shown("[data-project-thread]");
		await shot(`threads-${scheme}`);
		await tab("Settings");
		await shot(`settings-${scheme}`);
	}
	await browser.colorScheme("light");
	for (const name of ["Context", "Scheduled"]) {
		await tab(name);
		await shot(name.toLowerCase());
	}
	await tab("Threads");
	await shown("[data-project-suggestion]");
	await browser.click("[data-project-suggestion] button");
	// The started thread opens in the Overview's place, in the address too.
	await browser.wait(`location.pathname.includes("/thread/")`);
	await shot("started");
	await browser.evaluate("history.back()");
	await shown('[data-project-group="review"] [data-project-thread]');
	await browser.click('[data-project-group="review"] button');
	await browser.wait(`document.body.textContent.includes("connection pool")`);
	await shot("thread");
	await page.open(at + app);
	await shown("[data-project-thread]");
	await pause(1000);
	for (let up = 0; up < 5; up++) {
		await browser.evaluate(`document.querySelector("[data-transcript-scroller]").scrollBy(0, -1000)`);
		await pause(200);
	}
	await shown("[data-project-started]");
	await browser.evaluate(`document.querySelector("[data-project-report] summary")?.click()`);
	await shot("start-card");
	await browser.evaluate(
		`[...document.querySelectorAll("button")].find((one) => one.getAttribute("aria-label") === "More to make")?.click()`,
	);
	await pause(500);
	await browser.evaluate(
		`[...document.querySelectorAll('[role="menuitem"]')].find((one) => one.textContent.includes("Coordinated"))?.click()`,
	);
	await shot("new-project");
	await browser.size(PHONE);
	await page.open(at + app);
	await shown("button[data-project-overview]");
	await shot("phone");
	await browser.click("button[data-project-overview]");
	await shown("[data-project-thread]");
	await shot("phone-overview");
}

function pause(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A project with a thread in each group, suggestions, a schedule and a file; where its page is. */
async function seed({ server, as }: OpenedPage): Promise<{ at: string }> {
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const model = async (name: string, script: string[]) => {
		const provider = await testModelProvider(server, { workspace: pi, by: as, script, name }, context);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	const worker = await model("Worker", [
		"The p95 went from 340 ms to 180 ms.\n\n- Sized the connection pool to the instance count\n- `make test` and `make lint` pass\n\nhttps://github.com/acme/payments-api/pull/212",
	]);
	const slow = await model("Slow", [callAnswer("bash", { command: "sleep 40" }), "Done."]);
	const start = (title: string, task: string, by = worker) => callAnswer("start_thread", { title, task, model: by });
	const lead = await model("Lead", [
		start("Tune the connection pool", "Find why p95 is high under load and fix the pool."),
		"I started a thread for the connection pool.",
		"The pool fix is ready for review in #212: p95 went from 340 ms to 180 ms.",
	]);
	const goal = "Hold p95 latency of the payments API under 200 ms";
	const { workspace, project, conversation } = await (await server.client(as, context)).root(async (ctx) => {
		const at = withTicks(await ctx.get(Workspace, { workspace: pi }), "make")!;
		const { workspace } = await at.makeWorkspace(
			{
				kind: CoordinatedProject.name,
				name: "Payments latency",
				input: { folder, model: lead, goal, explore: false },
			},
			ctx,
		);
		const things = await ctx.get(ThingsList, { workspace, kind: CoordinatorKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the coordinator", ctx))).rows;
		const project = idOf(CoordinatorKind, row!)!;
		const thing = withTicks(await ctx.get(CoordinatorKind.contract, { workspace, thing: project }), "read")!;
		const conversation = await until(thing.conversation, (one) => one !== null, within("the conversation", ctx));
		return { workspace, project, conversation: conversation! };
	}, context);
	await server.host.root(async (ctx) => {
		const engine = await ctx.get(Engine, {});
		const store = await ctx.get(ProjectsStore, {});
		const author = { kind: "person", person: as.person, name: "Ann" } as const;
		const text = "p95 is at 340 ms since Monday, can you look at the pool?";
		await (await ctx.get(SessionControl, { session: conversation })).send({ text, author, requestId: "1" }, ctx);
		await pause(4000);
		const pool = (await store.rows({ project }, ctx))[0]!.thread;
		const pr = (over: Partial<PullRequest>): PullRequest => ({
			url: "https://github.com/acme/payments-api/pull/212",
			number: 212,
			title: "Size the connection pool to the instance count",
			state: "open",
			draft: false,
			approved: false,
			autoMerge: false,
			checks: "passing",
			head: "abc",
			commentedAt: 0,
			...over,
		});
		await store.changeThread({ thread: pool, set: { pr: pr({}) } }, ctx);
		const more = async (title: string, by: typeof worker) =>
			(await engine.startThread({ project, title, task: title, startedBy: "coordinator", model: by }, ctx)).thread;
		const landing = await more("Cache the merchant lookup", worker);
		const done = await more("Profile the checkout endpoint", worker);
		await more("Upgrade the Postgres driver", slow);
		await more("Compare tracing overhead", worker);
		await pause(2500);
		const cache = pr({ number: 209, approved: true, autoMerge: true, checks: "pending" });
		await store.changeThread({ thread: landing, set: { pr: cache } }, ctx);
		await store.changeThread({ thread: done, set: { resolvedAt: epochNow() } }, ctx);
		const threads = [
			{ title: "Load-test the new pool size", task: "Run the k6 script against staging and compare p95." },
			{ title: "Alert on pool exhaustion", task: "Add an alert when waiting connections stay above zero." },
		];
		await store.suggest({ project, threads }, ctx);
		const schedule = {
			title: "Weekly latency report",
			task: "Report",
			time: "09:00",
			days: [1],
			timezone: "Europe/Prague",
		};
		await store.schedule({ project, ...schedule, nextAt: epochPlus(epochNow(), 86_400_000) }, ctx);
		await store.change(
			{ project, set: { instructions: "Branch from main and open one draft pull request per thread." } },
			ctx,
		);
	}, context);
	await writeFile(join(projectHome(project).files, "latency-2026-12.md"), "# Latency\n\np95: 180 ms\n");
	return { at: `/w/${pi}/${workspace}` };
}
