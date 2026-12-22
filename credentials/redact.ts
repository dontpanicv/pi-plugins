// Takes credentials out of text: each value as it is, and in the forms a program commonly prints it (base64, also
// inside a longer base64 text such as a Basic authorization header, hex, URL and JSON escapes, a multi-line value's
// lines). A value cut up or transformed otherwise is not recognized.

/** What stands where a value was. */
export const REDACTED = "[redacted]";

/** The shortest encoded form or line taken out: a shorter one is in too much ordinary text. */
const PART_MIN = 8;

/** Every text to take out for `values`. */
function formsOf(values: readonly string[]): string[] {
	const forms = new Set<string>();
	for (const value of values) {
		if (value === "") continue;
		forms.add(value);
		const parts = [
			value.trim(),
			...value.split(/\r?\n/).map((line) => line.trim()),
			encodeURIComponent(value.toWellFormed()),
			JSON.stringify(value).slice(1, -1),
			Buffer.from(value).toString("hex"),
			Buffer.from(value).toString("hex").toUpperCase(),
			...base64Of(value),
		];
		for (const part of parts) if (part.length >= PART_MIN) forms.add(part);
	}
	return [...forms];
}

/** The base64 characters only `value` decides, at each of the three places it can start in a longer text. */
function base64Of(value: string): string[] {
	const bytes = Buffer.from(value);
	return [0, 1, 2].flatMap((before) => {
		const text = Buffer.concat([Buffer.alloc(before), bytes]).toString("base64");
		const own = text.slice(Math.ceil((before * 8) / 6), Math.floor(((before + bytes.length) * 8) / 6));
		return [own, own.replaceAll("+", "-").replaceAll("/", "_")];
	});
}

/** Takes a set of values out of texts. */
export type Redactor = {
	/** `text` without them. */
	text(text: string): string;
	/** `value` (JSON) with every string and key without them; a picture's bytes are left as they are. */
	json<T>(value: T): T;
	/** For a text that comes in chunks: a value split between two is found too. */
	stream(): { push(chunk: string): string; end(): string };
};

/** The redactor of `values`; `undefined` for none. */
export function redactorOf(values: readonly string[]): Redactor | undefined {
	// The longest first, so one that starts another is not taken for it.
	const forms = formsOf(values).sort((a, b) => b.length - a.length);
	const longest = forms[0]?.length;
	if (longest === undefined) return undefined;
	const pattern = new RegExp(forms.map((form) => RegExp.escape(form)).join("|"), "g");
	const text = (from: string) => from.replace(pattern, REDACTED);
	const json = (value: unknown): unknown => {
		if (typeof value === "string") return text(value);
		if (Array.isArray(value)) return value.map(json);
		if (typeof value !== "object" || value === null) return value;
		if ("type" in value && value.type === "image") return value;
		return Object.fromEntries(Object.entries(value).map(([key, member]) => [text(key), json(member)]));
	};
	return {
		text,
		json: <T>(value: T) => json(value) as T,
		stream: () => {
			let held = "";
			return {
				push: (chunk) => {
					held += chunk;
					// A form starting before `sure` is in `held` whole; one starting later may still be coming.
					const sure = held.length - longest + 1;
					if (sure <= 0) return "";
					let out = "";
					let from = 0;
					for (const match of held.matchAll(pattern)) {
						if (match.index >= sure) break;
						out += held.slice(from, match.index) + REDACTED;
						from = match.index + match[0].length;
					}
					if (from < sure) {
						out += held.slice(from, sure);
						from = sure;
					}
					held = held.slice(from);
					return out;
				},
				end: () => {
					const rest = text(held);
					held = "";
					return rest;
				},
			};
		},
	};
}
