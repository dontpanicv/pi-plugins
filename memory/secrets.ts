// What a memory never keeps: every later session of the place reads it, and so do the people there. Only shapes that are
// hardly ever anything else: a refusal of a harmless note would teach nobody anything.

const SHAPES: readonly (readonly [string, RegExp])[] = [
	["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
	["an Anthropic or OpenAI API key", /\bsk-(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{32,}/],
	["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
	["a GitLab token", /\bglpat-[A-Za-z0-9_-]{20,}/],
	["an AWS access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
	["a Slack token", /\bxox[abeoprs]-[A-Za-z0-9-]{20,}/],
	["a Google API key", /\bAIza[A-Za-z0-9_-]{35}/],
	["a Stripe key", /\b[rs]k_live_[A-Za-z0-9]{20,}/],
	["a signed token (JWT)", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/],
	["a password in an address", /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s:/@$<{*]{6,}@/i],
];

/** What secret `text` seems to hold, in words; `undefined`: none seen. */
export function secretIn(text: string): string | undefined {
	return SHAPES.find(([, shape]) => shape.test(text))?.[0];
}
