// MEMORY.md as it is loaded: its first 200 lines or 25 KB, whichever comes first, without its frontmatter and its
// block-level HTML comments (notes for people), as Claude Code loads it. A write that leaves it near or past a limit is
// told so, since what is past the limit reaches no session.

/** How many lines of the index are loaded. */
export const INDEX_LINES = 200;

/** How many bytes of the index are loaded. */
export const INDEX_BYTES = 25_000;

/** From which share of a limit a write is reminded to shorten the index. */
const NEAR = 0.8;

/** The share of the limit a rewrite is asked to get under: room to grow again. */
const REWRITE_TO = 0.7;

/** What of `text`, the index as stored, counts and is loaded. */
function content(text: string): string {
	const body = text.replace(/^---\n[\s\S]*?\n---(\n|$)/, "");
	const kept: string[] = [];
	let fence: string | undefined;
	let comment = false;
	for (const line of body.split("\n")) {
		if (comment) {
			comment = !line.includes("-->");
			continue;
		}
		const mark = /^\s*(```|~~~)/.exec(line)?.[1];
		if (mark !== undefined) fence = fence === undefined ? mark : fence === mark ? undefined : fence;
		if (fence === undefined && line.trimStart().startsWith("<!--")) {
			comment = !line.includes("-->");
			continue;
		}
		kept.push(line);
	}
	return kept.join("\n").trim();
}

/** The part of the index `text` that is loaded, and whether something was left out. */
export function loadedIndex(text: string): { readonly text: string; readonly cut: boolean } {
	const whole = content(text);
	const lines: string[] = [];
	let bytes = 0;
	for (const line of whole.split("\n")) {
		bytes += Buffer.byteLength(line) + 1;
		if (lines.length === INDEX_LINES || bytes > INDEX_BYTES) return { text: lines.join("\n"), cut: true };
		lines.push(line);
	}
	return { text: whole, cut: false };
}

/** What a write that left the index as `text` is told: nothing, a reminder, or an error past a limit. */
export function indexReport(text: string): { readonly text: string; readonly error: boolean } | undefined {
	const whole = content(text);
	const lines = whole === "" ? 0 : whole.split("\n").length;
	const bytes = Buffer.byteLength(whole);
	const kb = (count: number) => `${(count / 1000).toFixed(1)}KB`;
	const advice = "keep one line per entry, move detail into topic files, and merge or drop stale entries.";
	const byLines = lines / INDEX_LINES >= bytes / INDEX_BYTES;
	const [now, limit, target] = byLines
		? [`${lines} lines`, `${INDEX_LINES}-line`, `${INDEX_LINES * REWRITE_TO} lines`]
		: [kb(bytes), kb(INDEX_BYTES), kb(INDEX_BYTES * REWRITE_TO)];
	if (lines > INDEX_LINES || bytes > INDEX_BYTES)
		return {
			error: true,
			text:
				`Error: this write left the memory index at MEMORY.md at ${now}, over its ${limit} read limit. The write ` +
				"succeeded, but everything past the limit is dropped each time the index is loaded. " +
				`Rewrite it to under ${target} now: ${advice}`,
		};
	if (lines < INDEX_LINES * NEAR && bytes < INDEX_BYTES * NEAR) return undefined;
	return { error: false, text: `The memory index is at ${now}, near its ${limit} read limit. Compact it: ${advice}` };
}
