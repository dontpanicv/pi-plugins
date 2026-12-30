// Pictures of the row on a Pi of its own (an isolated test server and a headless Chromium) with made-up limits.
//
//   CHROMIUM_BIN=<a Chromium> [WITH=<another plugin's folder>] npm run preview [-- <folder>]
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = process.argv[2] ?? join(tmpdir(), "limits-shots");
const WITH = process.env.WITH;

const DESKTOP = { width: 1200, height: 760, phone: false } as const;
const PHONE = { width: 390, height: 760, phone: true } as const;

/** In place of the plugin's `claude.ts`: a session used too fast, a week about even, one model's week with much left. */
const MADE_UP = `
import type { EpochMs } from "@earendil-works/pi-roam/v1";
const HOUR = 3_600_000;
const limit = (id: string, left: number, hoursLeft: number, hours: number, model = "") =>
	({ id, left, resetsAt: (Date.now() + hoursLeft * HOUR) as EpochMs, lengthMs: hours * HOUR, model });
export const claudeReader = (..._given: unknown[]) => async () => [
	{ id: "a", name: "Anthropic", readAt: Date.now() as EpochMs, error: "",
		limits: [limit("s", 38, 3.1, 5), limit("w", 61, 100, 168), limit("m", 82, 100, 168, "Fable")] },
];
`;

const parent = await mkdtemp(join(tmpdir(), "limits-preview-"));
let page: OpenedPage | undefined;
try {
	const plugins = [await copyOf(ROOT)];
	await writeFile(join(plugins[0]!, "claude.ts"), MADE_UP);
	if (WITH !== undefined) plugins.push(await copyOf(resolve(WITH)));
	page = await openPage({ plugins, as: owner, viewport: DESKTOP, allowWarnings: "pictures only" }, context);
	await mkdir(OUT, { recursive: true });
	await pictures(page);
	if (page.browser.errors.length > 0) console.error("The page's errors:\n", page.browser.errors.join("\n"));
} finally {
	await page?.close(context);
	await rm(parent, { recursive: true, force: true });
}

async function pictures({ browser, open }: OpenedPage): Promise<void> {
	const app = "/?app=pi.coding.app";
	for (const scheme of ["light", "dark"] as const) {
		await browser.colorScheme(scheme);
		await browser.size(DESKTOP);
		await open(app);
		await browser.wait(`document.querySelector("[data-limits]") !== null`);
		await pause(800);
		await shot(`row-${scheme}`);
		await browser.click("[data-limits]");
		await pause(500);
		await shot(`details-${scheme}`);
		await open(app);
		await browser.wait(`document.querySelector("[data-limits]") !== null`);
		await browser.click("[data-coding-rail-collapse]");
		await pause(600);
		await shot(`collapsed-${scheme}`);
		await browser.click("[data-coding-rail-collapse]");
		await browser.size(PHONE);
		await open(app);
		await browser.wait(`document.querySelector("[data-coding-rail-open]") !== null`);
		await browser.click("[data-coding-rail-open]");
		await pause(700);
		await shot(`drawer-${scheme}`);
	}

	async function shot(name: string): Promise<void> {
		await browser.screenshot(join(OUT, `${name}.png`));
		console.log(join(OUT, `${name}.png`));
	}
}

function pause(ms: number): Promise<void> {
	return new Promise((done) => setTimeout(done, ms));
}

/** A plugin's own files in a folder of their own: a test server refuses one whose `node_modules` holds Pi Roam. */
async function copyOf(root: string): Promise<string> {
	const dir = join(parent, basename(root));
	const left = new Set(["node_modules", "test", ".git", "docs"]);
	await cp(root, dir, { recursive: true, filter: (path) => path === root || !left.has(basename(path)) });
	return dir;
}
