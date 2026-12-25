// What an agent without bash looks with: the files of its folder, a search in them, and git's history and pull requests.
// Each runs one program with arguments made here; what the model gives is a pattern, a path or a revision, never an
// option, and git runs nothing the repository's configuration names.

import { type Context, described, invalid, obj, oneOf, opt, str } from "@earendil-works/pi-roam/v1";
import type { ToolExecutionApi } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";

type Env = NonNullable<ToolExecutionApi["env"]>;

/** The most an answer holds, and how long a program may run. */
const SHOWN = 40_000;
const TIMEOUT_MS = 30_000;

const GIT = [
	"git",
	"--no-optional-locks",
	"--no-pager",
	"-c",
	"core.fsmonitor=false",
	"-c",
	"core.quotepath=off",
	"-c",
	"diff.external=",
	"-c",
	"color.ui=false",
];

const PATH = opt(
	described(str({ min: 1, max: 1000 }), "A file or folder below your working folder; left out: all of it."),
);

export function lookTools() {
	return [
		defineTool({
			name: "list_files",
			direct: true,
			description:
				"Lists the files of your working folder, what git ignores left out (without git: hidden folders left out).",
			parameters: obj({ path: PATH }),
			replay: "safe",
			execute: async ({ path }, api, context) => {
				const env = envOf(api);
				const listed = await run(
					env,
					[...GIT, "ls-files", "--cached", "--others", "--exclude-standard", "--", below(path)],
					context,
				);
				if (listed.code === 0) return said(listed);
				return said(await run(env, ["find", below(path), "-type", "f", "-not", "-path", "*/.*"], context));
			},
		}),
		defineTool({
			name: "search_files",
			direct: true,
			description: "Searches the files of your working folder for an extended regular expression, line by line.",
			parameters: obj({
				pattern: described(str({ min: 1, max: 1000 }), "POSIX extended regular expression, as grep -E takes it."),
				path: PATH,
				ignoreCase: opt(described(oneOf("yes", "no"), "no when left out.")),
			}),
			replay: "safe",
			execute: async ({ pattern, path, ignoreCase }, api, context) => {
				const env = envOf(api);
				const flags = ["-nIE", ...(ignoreCase === "yes" ? ["-i"] : []), "-e", pattern, "--", below(path)];
				const found = await run(env, [...GIT, "grep", "--untracked", ...flags], context);
				// 0: found, 1: nothing; more: no repository here.
				const answer = (found.code ?? 2) <= 1 ? found : await run(env, ["grep", "-r", ...flags], context);
				return answer.code === 1 ? textOf("Nothing found.") : said(answer);
			},
		}),
		defineTool({
			name: "git_read",
			direct: true,
			description:
				"Reads git and GitHub: `log`, `diff`, `show`, `branches`, `status` of the repository you work in, or a pull " +
				"request (`pr`: what it says and its comments; `pr-diff`: its changes).",
			parameters: obj({
				what: oneOf("log", "diff", "show", "branches", "status", "pr", "pr-diff"),
				ref: opt(
					described(
						str({ min: 1, max: 300 }),
						"A revision or range (main, abc123, origin/main...feature, main:src/a.ts for `show`); for a pull " +
							"request its number or address.",
					),
				),
				path: PATH,
			}),
			replay: "safe",
			execute: async ({ what, ref, path }, api, context) =>
				said(await run(envOf(api), readArgs(what, ref, path), context)),
		}),
	];
}

/** The command that reads `what`. */
export function readArgs(what: string, ref: string | undefined, path: string | undefined): string[] {
	if (what === "pr" || what === "pr-diff") {
		if (ref === undefined || !/^(\d+|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)$/.test(ref))
			throw invalid("args", "spaces: `ref` names the pull request by its number or its address");
		return what === "pr" ? ["gh", "pr", "view", ref, "--comments"] : ["gh", "pr", "diff", ref];
	}
	if (ref?.startsWith("-")) throw invalid("args", `spaces: ${ref} is no revision`);
	const at = ref === undefined ? [] : [ref];
	const under = path === undefined ? [] : [below(path)];
	const plain = ["--no-ext-diff", "--no-textconv"];
	switch (what) {
		case "log":
			return [...GIT, "log", "-n", "50", "--date=short", "--format=%h %ad %an: %s", ...at, "--", ...under];
		case "diff":
			return [...GIT, "diff", ...plain, ...at, "--", ...under];
		case "show":
			// `main:src/a.ts` names a file already: a path beside it is no revision's.
			return [...GIT, "show", ...plain, ...at, ...(under.length === 0 ? [] : ["--", ...under])];
		case "branches":
			return [
				...GIT,
				"branch",
				"--all",
				"--sort=-committerdate",
				"--format=%(refname:short) %(committerdate:short) %(subject)",
			];
		default:
			return [...GIT, "status", "--short", "--branch"];
	}
}

/** `path` as an argument that no program takes for an option. */
function below(path = "."): string {
	return path.startsWith("-") ? `./${path}` : path;
}

function envOf({ env }: Pick<ToolExecutionApi, "env">): Env {
	if (env === undefined) throw invalid("args", "spaces: this session works in no folder");
	return env;
}

type Ran = { readonly code: number | null; readonly out: string; readonly err: string; readonly cut: boolean };

/** Runs `argv` in the agent's folder, its output kept to `SHOWN`. */
async function run(env: Env, argv: readonly string[], context: Context): Promise<Ran> {
	let out = "";
	let err = "";
	const result = await env.exec(
		argv,
		{
			cwd: env.cwd,
			timeout: TIMEOUT_MS,
			env: { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat", NO_COLOR: "1", LC_ALL: "C" },
			onOutput: (text, _context, { stream }) => {
				if (stream === "stderr") err = (err + text).slice(0, 2000);
				else if (out.length <= SHOWN) out += text;
			},
		},
		context,
	);
	if (!result.ok) {
		context.abortSignal?.throwIfAborted();
		return { code: null, out: "", err: result.error.message, cut: false };
	}
	return { code: result.value.exitCode, out: out.slice(0, SHOWN), err, cut: out.length > SHOWN };
}

function said({ code, out, err, cut }: Ran) {
	if (code !== 0) throw invalid("args", `spaces: ${err.trim().split("\n")[0] || `ended with code ${code}`}`);
	return textOf(out.trim() === "" ? "Nothing." : `${out}${cut ? "\n\n[cut: ask for less]" : ""}`);
}

function textOf(text: string) {
	return { output: [{ type: "text" as const, text }] };
}
