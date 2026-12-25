// The stamps on an agent's memory file that begins with YAML frontmatter: when it was written last (`modified`, how
// current the fact is) and the session it came from (`originSessionId`). They go into the `metadata` block where the
// file has one, else beside the other fields. Edited as text: the rest of the frontmatter stays as it was written.

/** `text` with its stamps; `text` itself when it has no frontmatter. */
export function stamped(text: string, { modified, session }: { modified: string; session: string | undefined }) {
	const found = /^---\n([\s\S]*?)\n---(?=\n|$)/.exec(text);
	if (found === null) return text;
	const lines = found[1]!.split("\n");
	const block = lines.indexOf("metadata:");
	const indent = block < 0 ? "" : "  ";
	let end = lines.length;
	if (block >= 0) {
		end = block + 1;
		while (end < lines.length && /^\s+\S/.test(lines[end]!)) end += 1;
	}
	const first = block < 0 ? 0 : block + 1;
	const at = (name: string) =>
		lines.findIndex((line, index) => index >= first && index < end && line.trim().startsWith(`${name}:`));
	if (session !== undefined && at("originSessionId") < 0) {
		lines.splice(end, 0, `${indent}originSessionId: ${session}`);
		end += 1;
	}
	const line = `${indent}modified: ${modified}`;
	const old = at("modified");
	if (old < 0) lines.splice(end, 0, line);
	else lines[old] = line;
	return `---\n${lines.join("\n")}\n---${text.slice(found[0].length)}`;
}
