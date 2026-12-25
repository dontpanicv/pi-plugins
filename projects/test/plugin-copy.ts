// The plugin's own files in a folder of their own: a test server refuses a plugin folder whose `node_modules` holds
// Pi Roam (its built-in plugins would lie inside this one).
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Copies the plugin: the copy's folder, and its removal. */
export async function pluginCopy(): Promise<{ readonly dir: string; remove(): Promise<void> }> {
	const parent = await mkdtemp(join(tmpdir(), "plugin-copy-"));
	const dir = join(parent, basename(ROOT));
	const left = new Set(["node_modules", "test", ".git"]);
	await cp(ROOT, dir, { recursive: true, filter: (path) => !left.has(basename(path)) });
	return { dir, remove: () => rm(parent, { recursive: true, force: true }) };
}
