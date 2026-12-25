// The memory kind on its server: who may do what, many writers at once, a person's saves against the agents', the switch,
// and a memory that is gone.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, refused, within } from "@earendil-works/pi-roam/v1/testing";
import { type MemoryId, MemoryKind } from "../contract.ts";
import { INDEX } from "../paths.ts";
import { memoryPlugin } from "../plugin.ts";
import server from "../server.ts";
import { MemoryStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof MemoryKind>;
let memory: MemoryId;
beforeEach(async () => {
	k = await kindServer({ name: memoryPlugin.name, root: ROOT, server }, MemoryKind, context);
	memory = await k.thingIn(k.pi);
});
afterEach(() => k.close());

it("loses no write of forty at once", async () => {
	const ann = await k.person("Ann");
	await k.holding(ann, k.pi, memory, async (ref, ctx) => {
		await Promise.all(
			Array.from({ length: 40 }, (_, n) =>
				Promise.all([
					ref.run!(
						{ command: "insert", path: INDEX, insert_line: 0, insert_text: `- [${n}](${n}.md): note` },
						ctx,
					),
					ref.run!({ command: "create", path: `/memories/${n}.md`, file_text: `Note ${n}` }, ctx),
				]),
			),
		);
		const { text } = (await ref.readFile!({ path: INDEX }, ctx))!;
		for (let n = 0; n < 40; n += 1) assert.ok(text.includes(`- [${n}](${n}.md): note\n`), `note ${n}`);
		await until(ref.files!, (files) => files.length === 41, within("the files", ctx));
		assert.equal(ref.files!.value[0]!.path, INDEX);
		await until(ref.index!, ({ text: index }) => index === text.trim(), within("the index", ctx));
		// Two making one file: one is told, and the other's text stands.
		const made = await Promise.all(
			["A", "B"].map((file_text) => ref.run!({ command: "create", path: "/memories/same.md", file_text }, ctx)),
		);
		assert.deepEqual(made.map(({ error }) => error).sort(), [false, true]);
	});
});

it("saves a person's edit only over the text it started from", async () => {
	const ann = await k.person("Ann");
	await k.holding(ann, k.pi, memory, async (ref, ctx) => {
		const first = await ref.saveFile!({ path: INDEX, text: "- one\n", rev: "" }, ctx);
		assert.equal(first.kind, "saved");
		assert.deepEqual(await ref.saveFile!({ path: INDEX, text: "- two\n", rev: "" }, ctx), { kind: "changed" });
		await ref.run!({ command: "insert", path: INDEX, insert_line: 1, insert_text: "- agent's" }, ctx);
		const rev = first.kind === "saved" ? first.rev : "";
		assert.deepEqual(await ref.saveFile!({ path: INDEX, text: "- mine\n", rev }, ctx), { kind: "changed" });
		assert.equal((await ref.readFile!({ path: INDEX }, ctx))!.text, "- one\n- agent's\n");
		await refused(ref.deleteFile!({ path: INDEX }, ctx), "invalid", "noDeleteIndex");
		const key = `AKIA${"A".repeat(16)}`;
		const now = (await ref.readFile!({ path: INDEX }, ctx))!.rev;
		await refused(ref.saveFile!({ path: INDEX, text: key, rev: now }, ctx), "invalid", "secret");
		await ref.run!({ command: "create", path: "/memories/a.md", file_text: "A" }, ctx);
		const a = (await ref.readFile!({ path: "/memories/a.md" }, ctx))!;
		await ref.deleteFile!({ path: "/memories/a.md" }, ctx);
		assert.equal(await ref.readFile!({ path: "/memories/a.md" }, ctx), null);
		assert.deepEqual(await ref.saveFile!({ path: "/memories/a.md", text: "back", rev: a.rev }, ctx), {
			kind: "changed",
		});
	});
});

it("switches off for the agents, the files kept", async () => {
	const ann = await k.person("Ann");
	await k.holding(ann, k.pi, memory, async (ref, ctx) => {
		await ref.run!({ command: "create", path: INDEX, file_text: "- one" }, ctx);
		await ref.setEnabled!({ enabled: false }, ctx);
		await until(ref.enabled!, (on) => !on, within("off", ctx));
		await refused(ref.view!({ command: "view", path: "/memories" }, ctx), "invalid");
		await refused(ref.run!({ command: "delete", path: "/memories/x" }, ctx), "invalid");
		assert.equal((await ref.readFile!({ path: INDEX }, ctx))!.text, "- one");
		await ref.setEnabled!({ enabled: true }, ctx);
		assert.equal((await ref.view!({ command: "view", path: INDEX }, ctx)).error, false);
	});
});

it("clears a deleted memory's files, twice as well", async () => {
	const other = await k.thingIn(k.pi).catch(() => undefined);
	assert.equal(other, undefined, "one memory a place");
	await asServer(async (ctx) => {
		const store = await ctx.get(MemoryStore, {});
		await store.run({ memory, command: { command: "create", path: "/memories/a.md", file_text: "A" } }, ctx);
		await store.clear({ memory }, ctx);
		await store.clear({ memory }, ctx);
		assert.equal(await store.read({ memory, path: "/memories/a.md" }, ctx), null);
	});
});

function asServer<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return k.host.root(fn, context);
}
