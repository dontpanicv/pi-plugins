// The look hangs on names it doesn't own: Pi Roam's `data-…` marks and the readable part of its and Elanor's class
// names. A release that renames one leaves a rule doing nothing, unseen: these cases name it instead. After raising
// `@earendil-works/pi-roam`, run them, then look at `npm run preview`.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ROAM = join(ROOT, "node_modules", "@earendil-works", "pi-roam");
const ELANOR = join(ROOT, "node_modules", "@earendil-works", "elanor-react", "dist");
const TOKENS = join(ROOT, "node_modules", "@earendil-works", "design-tokens", "dist", "pi", "tokens.css");

const sheets = (await readdir(ROOT)).filter((name) => name.endsWith(".css"));
const css = (await Promise.all(sheets.map((name) => readFile(join(ROOT, name), "utf8"))))
	.join("\n")
	.replace(/\/\*[\s\S]*?\*\//g, "");

it("loads every stylesheet", async () => {
	const web = await readFile(join(ROOT, "web.ts"), "utf8");
	assert.deepEqual(
		sheets.filter((name) => !web.includes(`import "./${name}";`)),
		[],
	);
});

it("uses only marks Pi Roam and Elanor set", async () => {
	const code = `${await sources(join(ROAM, "plugins"), /\.tsx?$/)}\n${await sources(ELANOR, /\.(js|css)$/)}`;
	const marks = new Set([...css.matchAll(/\[(data-[a-z-]+)/g)].map((match) => match[1]!));
	assert.ok(marks.size > 20);
	assert.deepEqual(
		[...marks].filter((mark) => !code.includes(mark) && !code.includes(camel(mark))),
		[],
	);
});

it("uses only class names Pi Roam and Elanor have", async () => {
	const elanor = await readFile(join(ELANOR, "elanor.min.css"), "utf8");
	const modules = new Map<string, string>();
	for (const path of await files(join(ROAM, "plugins"), /\.module\.css$/)) {
		const name = basename(path, ".module.css").replaceAll("-", "_");
		modules.set(name, (modules.get(name) ?? "") + (await readFile(path, "utf8")));
	}
	const parts = [...css.matchAll(/\[class[*$]="([^"]+)"\]/g)].map((match) => match[1]!.trim());
	assert.ok(parts.length > 5);
	const missing = parts.filter((part) => {
		if (part.includes("-module_")) return !elanor.includes(`.${part}`);
		// `_<file>_<class>`, as the plugin build names a module's class.
		const at = part.lastIndexOf("_");
		return !new RegExp(`\\.${part.slice(at + 1)}\\b`).test(modules.get(part.slice(1, at)) ?? "");
	});
	assert.deepEqual(missing, []);
});

it("sets only tokens the brand has", async () => {
	const tokens = await readFile(TOKENS, "utf8");
	const set = new Set([...css.matchAll(/^\s*(--(?:semantic|primitive)-[\w-]+):/gm)].map((match) => match[1]!));
	assert.deepEqual(
		[...set].filter((token) => !tokens.includes(`${token}:`)),
		[],
	);
});

it("has the same dark values for the device's scheme and a person's choice", () => {
	const device = block(":root:root:root:not([data-color-scheme]) {");
	assert.ok(device.length > 20);
	assert.deepEqual(block(':root:root:root[data-color-scheme="dark"] {'), device);
});

/** The declarations of the rule starting with `head`, a line each. */
function block(head: string): string[] {
	const start = css.indexOf(head) + head.length;
	return css
		.slice(start, css.indexOf("}", start))
		.split(";")
		.map((line) => line.trim().replace(/\s+/g, " "))
		.filter((line) => line !== "");
}

/** `data-top-bar` as `dataset` names it (`topBar`). */
function camel(mark: string): string {
	return `dataset.${mark.slice(5).replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())}`;
}

async function sources(folder: string, kind: RegExp): Promise<string> {
	return (await Promise.all((await files(folder, kind)).map((path) => readFile(path, "utf8")))).join("\n");
}

async function files(folder: string, kind: RegExp): Promise<string[]> {
	const names = await readdir(folder, { recursive: true });
	return names.filter((name) => kind.test(name)).map((name) => join(folder, name));
}
