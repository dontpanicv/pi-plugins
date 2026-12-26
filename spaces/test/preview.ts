// Pictures of a Space on a Pi of its own (an isolated test server and a headless Chromium), to see a change
// without touching a running Pi, and a walk through it: the switch on
// the start screen, a Space made from it, a suggestion started, a thread opened.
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
	type JsonValue,
	sessionOf,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import { type PullRequest, type SpaceId, SpaceKind, Spaces } from "../contract.ts";
import { Engine } from "../engine.ts";
import { spaceHome } from "../git.ts";
import type { Question } from "../questions.ts";
import { SpacesStore } from "../store.ts";
import { pluginCopy } from "./plugin-copy.ts";

const OUT = process.argv[2] ?? join(tmpdir(), "spaces-shots");
const DESKTOP = { width: 1440, height: 900, phone: false } as const;
const PHONE = { width: 390, height: 844, phone: true } as const;

const root = await realpath(await mkdtemp(join(tmpdir(), "spaces-preview-")));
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
	const { pi, home, space } = await seed(page);
	const app = "?app=pi.coding.app";
	const shot = async (name: string) => {
		await pause(800);
		await browser.screenshot(join(OUT, `${name}.png`));
		console.log(join(OUT, `${name}.png`));
	};
	const shown = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
	const press = (within: string, words: string) =>
		browser.evaluate(
			`[...document.querySelectorAll('${within} button, ${within} [role="tab"]')].find((one) => one.textContent.trim() === "${words}").click()`,
		);
	const field = '[data-composer-field] [role="textbox"]';

	// Every start screen has the switch: the new session's, a project's, the app's own. What was typed stays.
	for (const at of [`/w/${pi}/${home}`, `/w/${pi}`, `/w/${pi}/-/~new/${home}`]) {
		await page.open(at + app);
		await shown('[data-space-switch="session"]');
	}
	await shot("start-session");
	await browser.type(field, "Checks are slow since Monday");
	await press("[data-space-switch]", "Space");
	await shown('[data-space-switch="space"]');
	await shot("start-space");
	const seen = (selector: string) =>
		browser.evaluate<boolean>(`document.querySelector(${JSON.stringify(selector)})?.checkVisibility() === true`);
	assert.match(await browser.text(`[data-new-space] ${field}`), /Checks are slow/);
	assert.equal(await seen("[data-coding-start-composer]"), false);
	await browser.type(`[data-new-space] ${field}`, " Look at CI.");
	await pause(500);
	await press("[data-new-space] [data-space-switch]", "Session");
	await browser.wait(`document.querySelector("[data-new-space]") === null`);
	assert.equal(await seen("[data-coding-start-composer]"), true);
	assert.match(await browser.text(field), /Look at CI/);
	// At Pi itself too.
	await page.open(`/w/${pi}${app}`);
	await shown("[data-space-switch]");
	await press("[data-space-switch]", "Space");
	await shown("[data-new-space]");
	await shown("[data-coding-sidebar]");
	// The first message already reaches a coordinator, and the Overview is there.
	await page.open(`/w/${pi}/-/~new/${home}${app}`);
	await shown("[data-space-switch]");
	await press("[data-space-switch]", "Space");
	await shown("[data-new-space]");
	await browser.click('[data-new-space] button[aria-label="Send"]');
	await shown("[data-space-overview]");
	await browser.wait(`document.body.textContent.includes("I started a thread")`);
	await shot("made");
	// Sent: neither block keeps the words.
	await page.open(`/w/${pi}/-/~new/${home}${app}`);
	await shown("[data-space-switch]");
	await pause(500);
	assert.equal(await browser.text(field), "");

	for (const scheme of ["light", "dark"] as const) {
		await browser.colorScheme(scheme);
		await page.open(`/w/${pi}/${home}/${space}${app}`);
		await shown("[data-space-thread]");
		await shown("[data-space-graph]");
		await shot(`space-${scheme}`);
	}
	// In the sidebar the Space stands before its threads, and the session that isn't its stays unmarked.
	const rows = await browser.evaluate<string[]>(
		`[...document.querySelector('[data-coding-item="${space}"]').parentElement.children].sort((a, b) => a.style.order - b.style.order).map((row) => (row.dataset.spaceRow ?? "plain") + " " + row.querySelector("[data-coding-row-name]")?.textContent)`,
	);
	const at = rows.indexOf("space Payments latency");
	assert.deepEqual(
		rows.slice(at + 1, at + 7).map((row) => row.split(" ")[0]),
		Array(6).fill("thread"),
	);
	assert.ok(rows.includes("plain Explain the retry logic"));
	// The footer's parts stand on one line.
	const baselines = await browser.evaluate<number[]>(
		`(() => { const line = (within, words) => { const walk = document.createTreeWalker(document.querySelector(within), NodeFilter.SHOW_TEXT); let node; while ((node = walk.nextNode())) if (node.data.trim().startsWith(words)) break; const probe = document.createElement("span"); probe.style.cssText = "display:inline-block;width:0;height:0"; const box = document.createElement("span"); node.before(box); box.append(node, probe); const y = probe.getBoundingClientRect().bottom; box.before(node); box.remove(); return y; }; return [line("[data-space-button]", "Overview"), line("[data-composer-footer] [data-providers-model-trigger]", "faux")]; })()`,
	);
	assert.ok(Math.abs(baselines[0]! - baselines[1]!) < 0.6, `the footer's baselines: ${baselines.join(", ")}`);
	await browser.colorScheme("light");
	for (const name of ["Context", "Scheduled", "Settings"]) {
		await press("[data-space-overview]", name);
		await shot(name.toLowerCase());
	}
	await press("[data-space-overview]", "Threads");
	await shown("[data-space-suggestion]");
	await browser.click("[data-space-suggestion] button");
	await shown("[data-space-overview] [data-space-of-thread]");
	await shot("started");
	await press("[data-space-overview]", "All threads");
	await shown('[data-space-group="review"] button');
	await browser.click('[data-space-group="review"] button');
	await browser.wait(`document.querySelector("[data-space-overview]").textContent.includes("connection pool")`);
	await shot("thread");
	// The questions a thread waits on, answered where they stand.
	await press("[data-space-overview]", "All threads");
	await browser.click('[data-space-group="waiting"] button');
	await shown("[data-space-overview] [data-space-question]");
	await shot("questions");
	await browser.evaluate(
		`[...document.querySelectorAll("[data-space-overview] [data-space-question] input:not([type=text])")].filter((_, at) => at === 0 || at === 2).forEach((one) => one.click())`,
	);
	await shot("questions-picked");
	await browser.click("[data-space-overview] [data-space-answer]");
	await browser.wait(
		`document.querySelector("[data-space-overview]").textContent.includes("Resetting payments-staging-2")`,
	);
	await shot("questions-answered");
	const answers = await browser.text("[data-space-overview]");
	assert.match(answers, /Which staging database may I reset\?\s*payments-staging-2/);
	assert.equal(await browser.evaluate<boolean>(`document.querySelector("[data-space-answer]") === null`), true);
	await press("[data-space-overview]", "All threads");
	await browser.wait(`document.querySelector('[data-space-group="waiting"]') === null`);
	await browser.size(PHONE);
	await page.open(`/w/${pi}/${home}/${space}${app}`);
	await shown("[data-space-button]");
	await shot("phone");
	await browser.click("[data-coding-rail-open]");
	await shown("[data-coding-item-of] [data-coding-row]");
	await shown('[data-space-row="thread"]');
	await shot("phone-drawer");
	await page.open(`/w/${pi}/${home}/${space}${app}`);
	await shown("[data-space-button]");
	await browser.click("[data-space-button]");
	await shown("[data-space-thread]");
	await shot("phone-overview");
	await page.open(`/w/${pi}/-/~new/${home}${app}`);
	await shown("[data-space-switch]");
	await press("[data-space-switch]", "Space");
	await shown("[data-new-space]");
	await shot("phone-start");
}

function pause(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A project with a session and a Space: a thread in each group, suggestions, a schedule and a file. */
async function seed({ server, as }: OpenedPage) {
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
	const questions = [
		{
			question: "Which staging database may I reset?",
			options: [
				{ label: "payments-staging-2", description: "Nobody has used it this week.", recommended: true },
				{ label: "payments-staging-1", description: "The demo runs on it.", recommended: false },
			],
		},
		{
			question: "What should I check afterwards?",
			several: true,
			options: [{ label: "Migrations" }, { label: "Seed data" }, { label: "p95 under load" }],
		},
	] satisfies Question[] as JsonValue;
	const asks = await model("Asks", [
		callAnswer("ask_person", { questions }),
		"I can reset the data as soon as you pick a database.",
		"Resetting payments-staging-2 and checking migrations.",
	]);
	const by = { kind: "person", person: as.person } as const;
	const { home, session, atRoot } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const input = { folder: ids.folder(folder), model: lead };
		const { workspace: home } = await makeWorkspace(
			things,
			Project,
			{ workspace: pi, name: "Payments", input, by },
			ctx,
		);
		const make = async (name: string) =>
			sessionOf(
				(await makeWorkspace(things, SessionWorkspace, { workspace: home, name, input: {}, by }, ctx)).workspace,
			);
		await make("Explain the retry logic");
		const rooted = { workspace: pi, name: "Plan the holidays", input: { model: worker }, by };
		const atRoot = sessionOf((await makeWorkspace(things, SessionWorkspace, rooted, ctx)).workspace);
		await makeWorkspace(things, SessionWorkspace, { ...rooted, name: "A session at the top" }, ctx);
		return { home, session: await make("Payments latency"), atRoot };
	}, context);
	const [space, top] = (await (
		await server.client(as, context)
	).root(
		(ctx) =>
			Promise.all(
				[session, atRoot].map(async (one) => {
					await (await ctx.get(Spaces, {})).open({ session: one }, ctx);
					const things = await ctx.get(ThingsList, { workspace: one, kind: SpaceKind.name, from: "" });
					const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the Space", ctx));
					return idOf(SpaceKind, rows[0]!)!;
				}),
			),
		context,
	)) as [SpaceId, SpaceId];
	await server.host.root(async (ctx) => {
		const engine = await ctx.get(Engine, {});
		const store = await ctx.get(SpacesStore, {});
		const author = { kind: "person", person: as.person, name: "Ann" } as const;
		const text = "p95 is at 340 ms since Monday, can you look at the pool?";
		await (await ctx.get(SessionControl, { session })).send({ text, author, requestId: "1" }, ctx);
		await pause(4000);
		const pool = (await store.rows({ space }, ctx))[0]!.thread;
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
			(await engine.startThread({ space, title, task: title, startedBy: "space", model: by }, ctx)).thread;
		for (const title of ["Compare flights", "Find a house"])
			await engine.startThread({ space: top, title, task: title, startedBy: "space", model: worker }, ctx);
		const landing = await more("Cache the merchant lookup", worker);
		const done = await more("Profile the checkout endpoint", worker);
		await more("Upgrade the Postgres driver", slow);
		await more("Compare tracing overhead", worker);
		await more("Reset the staging data", asks);
		await pause(7000);
		const cache = pr({ number: 209, approved: true, autoMerge: true, checks: "pending" });
		await store.changeThread({ thread: landing, set: { pr: cache } }, ctx);
		await store.changeThread({ thread: done, set: { resolvedAt: epochNow() } }, ctx);
		const threads = [
			{ title: "Load-test the new pool size", task: "Run the k6 script against staging and compare p95." },
			{ title: "Alert on pool exhaustion", task: "Add an alert when waiting connections stay above zero." },
		];
		await store.suggest({ space, threads }, ctx);
		const schedule = {
			title: "Weekly latency report",
			task: "Report",
			time: "09:00",
			days: [1],
			timezone: "Europe/Prague",
		};
		await store.schedule({ space, ...schedule, nextAt: epochPlus(epochNow(), 86_400_000) }, ctx);
		await store.change(
			{
				space,
				set: {
					goal: "Hold p95 latency under 200 ms",
					instructions: "Branch from main and open one draft pull request per thread.",
				},
			},
			ctx,
		);
	}, context);
	await writeFile(join(spaceHome(space).files, "latency-2026-12.md"), "# Latency\n\np95: 180 ms\n");
	return { pi, home, space: session };
}
