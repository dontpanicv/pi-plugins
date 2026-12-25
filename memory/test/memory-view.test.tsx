// The memory's view on page stand-ins: the files and the open one, on a wide page and a phone; a save, a file changed
// meanwhile, a delete, the switch; what a reader without Write is offered.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type MemoryFile, MemoryKind, MemoryView } from "../contract.ts";
import web from "../web.tsx";

const pi = ids.workspace("pi");
const memory = ids.thing("m1", MemoryKind);
const TOPIC = "/memories/deploys.md";
const INDEX = "/memories/MEMORY.md";

let page: PageStandIns;
/** The server the test plays: each file's text and `rev`. */
let texts: Map<string, { text: string; rev: string }>;
let files: ReturnType<typeof standInValue<MemoryFile[]>>;
let enabled: ReturnType<typeof standInValue<boolean>>;

beforeEach(() => {
	texts = new Map([
		[INDEX, { text: "- [Deploys](deploys.md)\n", rev: "i1" }],
		[TOPIC, { text: "On Thursdays.\n", rev: "d1" }],
	]);
	files = standInValue<MemoryFile[]>(listed());
	enabled = standInValue<boolean>(true);
});
afterEach(() => page.close(context));

const listed = (): MemoryFile[] =>
	[...texts].map(([path, { text, rev }]) => ({ path, bytes: text.length, rev, updatedAt: ids.epochMs(1) }));

/** Writes a file on the test's server, as an agent does. */
function written(path: string, text: string, rev: string) {
	texts.set(path, { text, rev });
	files.set(listed());
}

async function open(viewport: typeof DESKTOP, ticks: string[]) {
	page = await pageStandIns(
		{
			viewport,
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				things: [{ thing: memory, kind: MemoryKind.name, name: "Memory", ticks }],
			},
			serve: [
				standIn(MemoryKind, ({ self }) => ({
					enabled: () => enabled.watch(self),
					files: () => files.watch(self),
					index: () => standInValue({ text: "", cut: false }).watch(self),
					view: async () => ({ text: "", error: false }),
					run: async () => ({ text: "", error: false }),
					readFile: async ({ path }) => texts.get(path) ?? null,
					saveFile: async ({ path, text, rev }) => {
						if (texts.get(path)?.rev !== rev) return { kind: "changed" as const };
						written(path, text, `${rev}+`);
						return { kind: "saved" as const, rev: `${rev}+` };
					},
					deleteFile: async ({ path }) => {
						texts.delete(path);
						files.set(listed());
						return null;
					},
					setEnabled: async ({ enabled: on }) => {
						enabled.set(on);
						return null;
					},
				})),
			],
			builtIns: ["preferences", "things", "transcript"],
			facets: [{ name: "vojtech.memory", facet: web }],
			address: `/w/${pi}/t/${memory}?view=${MemoryView}`,
		},
		context,
	);
	page.render(<Page />);
}

function Page() {
	return <PageView current page={usePageView()} />;
}

const editor = async (name: string) => (await page.screen.findByRole("textbox", { name })) as HTMLTextAreaElement;
const button = (name: string | RegExp) => page.screen.findByRole("button", { name });

it("opens on the index, and saves, follows and deletes a file", async () => {
	await open(DESKTOP, ["read", "write", "edit"]);
	assert.equal((await editor("MEMORY.md")).value, "- [Deploys](deploys.md)\n");
	assert.ok(page.screen.queryByRole("button", { name: "Delete" }) === null, "the index has no Delete");
	await page.user.click(await button(/^deploys\.md/));
	const field = await editor("deploys.md");
	await page.user.type(field, "Not in July.");
	await page.user.click(await button("Save"));
	await waitFor(() => assert.equal(texts.get(TOPIC)?.text, "On Thursdays.\nNot in July."));
	await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "Discard" }) === null));
	written(TOPIC, "An agent's.", "d9");
	await waitFor(() => assert.equal(field.value, "An agent's."));
	await page.user.click(await button("Delete"));
	const confirm = await waitFor(() => {
		const found = page.screen.getAllByRole("button", { name: "Delete" });
		assert.equal(found.length > 1, true);
		return found.at(-1)!;
	});
	await page.user.click(confirm);
	await waitFor(() => assert.equal(texts.has(TOPIC), false));
	await editor("MEMORY.md");
	assert.deepEqual(page.errors, []);
});

it("never writes over what an agent wrote while the person typed", async () => {
	await open(DESKTOP, ["read", "write"]);
	const field = await editor("MEMORY.md");
	await page.user.type(field, "- mine");
	written(INDEX, "- agent's\n", "i2");
	await page.screen.findByText(/changed while you were editing/);
	assert.equal(field.value, "- [Deploys](deploys.md)\n- mine");
	assert.equal(((await button("Save")) as HTMLButtonElement).disabled, true);
	await page.user.click(await button("Discard"));
	await waitFor(() => assert.equal(field.value, "- agent's\n"));
	assert.equal(texts.get(INDEX)?.text, "- agent's\n");
	assert.deepEqual(page.errors, []);
});

it("shows the files first on a phone, one at a time, and switches off", async () => {
	await open(PHONE, ["read", "write", "edit"]);
	await page.user.click(await page.screen.findByRole("switch"));
	await waitFor(() => assert.equal(enabled.value, false));
	assert.ok(page.screen.queryByRole("textbox") === null);
	await page.user.click(await button(/^deploys\.md/));
	await editor("deploys.md");
	assert.ok(page.screen.queryByRole("switch") === null);
	await page.user.click(await button("All files"));
	await button(/^MEMORY\.md/);
	assert.deepEqual(page.errors, []);
});

it("shows a reader the text, and nothing to change it with", async () => {
	await open(DESKTOP, ["read"]);
	await page.screen.findByText("- [Deploys](deploys.md)");
	assert.ok(page.screen.queryByRole("textbox") === null);
	assert.ok(page.screen.queryByRole("button", { name: "Save" }) === null);
	assert.deepEqual(page.errors, []);
});
