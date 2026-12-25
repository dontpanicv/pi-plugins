// The memory's paths, as Claude's memory tool has them: everything lives under `/memories`, and nothing outside it can
// be named. The files are rows of a table, never files on a disk, so a path that slipped through would name no secret;
// the checks keep one spelling per file and the tool's promise all the same.

/** The memory's directory. */
export const ROOT = "/memories";

/** The index: always there, read by every session at its start. */
export const INDEX = `${ROOT}/MEMORY.md`;

/** The longest path. */
export const PATH_MAX = 300;

/** A path as the memory keeps it, or why it is none. */
export type PathCheck =
	| { readonly kind: "path"; readonly path: string }
	| { readonly kind: "refused"; readonly why: string };

/** Checks `typed`, a path an agent or a person gave: in `/memories`, no way out of it, no trailing `/`. */
export function checkedPath(typed: string): PathCheck {
	const refused = (why: string): PathCheck => ({ kind: "refused", why: `Error: Invalid path ${typed}: ${why}` });
	if (typed.length > PATH_MAX) return refused(`at most ${PATH_MAX} characters`);
	// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this refuses
	if (/[\u0000-\u001f\u007f\\]/.test(typed)) return refused("no backslashes or control characters");
	if (/%(2e|2f|5c)/i.test(typed)) return refused("no URL-encoded separators or dots");
	const path = typed.normalize("NFC").replace(/\/$/, "");
	if (path !== ROOT && !path.startsWith(`${ROOT}/`)) return refused(`it must start with ${ROOT}`);
	const names = path.split("/").slice(1);
	if (names.some((name) => name.trim() === "" || name === "." || name === ".."))
		return refused("no empty, `.` or `..` parts");
	return { kind: "path", path };
}

/** Whether `path` is `directory` or lies in it. */
export function within(path: string, directory: string): boolean {
	return path === directory || path.startsWith(`${directory}/`);
}

/** The directories above `path`, below `/memories`. */
export function directoriesAbove(path: string): string[] {
	const names = path.slice(ROOT.length + 1).split("/");
	return names.slice(0, -1).map((_name, at) => `${ROOT}/${names.slice(0, at + 1).join("/")}`);
}
