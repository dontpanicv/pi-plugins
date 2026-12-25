// Git and GitHub on the machine Pi runs on: a worktree and branch per thread, its removal, and a pull request's state
// through the GitHub CLI with the login it has here.

import { mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";
import type { PullRequest } from "./contract.ts";

/** A thread's own checkout: where it works, its root, its branch and what that started from. */
export type Worktree = {
	readonly folder: string;
	readonly root: string;
	readonly branch: string;
	readonly base: string;
	/** The repository it belongs to. */
	readonly repository: string;
};

/** `title` as a piece of a branch or folder name. */
export function slugOf(title: string): string {
	const slug = title
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.slice(0, 40)
		.replace(/^-+|-+$/g, "");
	return slug === "" ? "thread" : slug;
}

/** The root of the repository `folder` is in; undefined: it is in none, or git isn't there. */
export async function repositoryOf(folder: string): Promise<string | undefined> {
	try {
		const { code, stdout } = await git(folder, ["rev-parse", "--show-toplevel"]);
		return code === 0 ? stdout.trim() : undefined;
	} catch {
		return undefined;
	}
}

/**
 * A new worktree of `repository` under `under`, on a new branch from `base`, else from the default branch as the remote
 * has it now, else from what is checked out; a thread works at the same place below its root as `folder` is.
 */
export async function addWorktree({
	repository,
	folder,
	under,
	title,
	id,
	base,
}: {
	readonly repository: string;
	readonly folder: string;
	readonly under: string;
	readonly title: string;
	/** Tells apart threads of one title. */
	readonly id: string;
	readonly base: string | undefined;
}): Promise<Worktree> {
	const name = `${slugOf(title)}-${id}`;
	const branch = `thread/${name}`;
	const root = join(under, name);
	// Offline, or no remote: what is here is the start.
	await git(repository, ["fetch", "--quiet", "origin"], 30_000).catch(() => undefined);
	const from = base ?? (await defaultBranch(repository));
	if (from.startsWith("-")) throw new Error(`"${from}" is no branch.`);
	await mkdir(dirname(root), { recursive: true });
	await must(repository, ["worktree", "add", "--quiet", "--no-track", "-b", branch, root, from], 120_000);
	const below = relative(await realpath(repository), await realpath(folder));
	return { folder: below === "" ? root : join(root, below), root, branch, base: from, repository };
}

/** Removes a worktree with nothing uncommitted in it; one with changes stays. Its branch stays always. */
export async function removeWorktree(repository: string, root: string): Promise<void> {
	await git(repository, ["worktree", "remove", root], 60_000);
}

/** `origin`'s default branch, else the current commit. */
async function defaultBranch(repository: string): Promise<string> {
	const { code, stdout } = await git(repository, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
	if (code === 0 && stdout.trim() !== "") return stdout.trim();
	for (const name of ["origin/main", "origin/master"])
		if ((await git(repository, ["rev-parse", "--verify", "--quiet", `${name}^{commit}`])).code === 0) return name;
	return "HEAD";
}

const PR_FIELDS =
	"url,number,title,state,isDraft,reviewDecision,autoMergeRequest,statusCheckRollup,headRefOid,comments,reviews";

/** What `gh` prints for `PR_FIELDS`. */
export type GitHubPr = {
	readonly url: string;
	readonly number: number;
	readonly title: string;
	readonly state: string;
	readonly isDraft: boolean;
	readonly reviewDecision: string | null;
	readonly autoMergeRequest: object | null;
	readonly statusCheckRollup: readonly {
		readonly status?: string;
		readonly conclusion?: string | null;
		readonly state?: string;
	}[];
	readonly headRefOid: string;
	readonly comments: readonly { readonly createdAt: string }[];
	readonly reviews: readonly { readonly submittedAt: string | null }[];
};

/** The pull request `named` (its address, or its branch) as GitHub has it, asked in `folder`; null: there is none. */
export async function pullRequestOf(folder: string, named: string, signal?: AbortSignal): Promise<PullRequest | null> {
	const { code, stdout, stderr } = await run("gh", folder, ["pr", "view", named, "--json", PR_FIELDS], 20_000, signal);
	if (code === 0) return pullRequest(JSON.parse(stdout) as GitHubPr);
	if (/no pull requests? found|Could not resolve to a PullRequest/i.test(stderr)) return null;
	throw new Error(stderr.trim().split("\n")[0] || `gh ended with code ${code}.`);
}

/** GitHub's pull request as the project keeps it. */
export function pullRequest(pr: GitHubPr): PullRequest {
	const times = [...pr.comments.map((one) => one.createdAt), ...pr.reviews.map((one) => one.submittedAt)];
	return {
		url: pr.url,
		number: pr.number,
		title: pr.title,
		state: pr.state === "MERGED" ? "merged" : pr.state === "OPEN" ? "open" : "closed",
		draft: pr.isDraft,
		approved: pr.reviewDecision === "APPROVED",
		autoMerge: pr.autoMergeRequest !== null,
		checks: checksOf(pr.statusCheckRollup),
		head: pr.headRefOid,
		commentedAt: Math.max(0, ...times.map((time) => (time === null ? 0 : Date.parse(time) || 0))),
	};
}

const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);

/** All checks as one: failing once one failed, pending while one runs. */
function checksOf(checks: GitHubPr["statusCheckRollup"]): PullRequest["checks"] {
	if (checks.length === 0) return "none";
	if (checks.some((check) => FAILED.has(check.conclusion ?? check.state ?? ""))) return "failing";
	const runs = (check: (typeof checks)[number]) =>
		check.state === undefined ? check.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(check.state);
	return checks.some(runs) ? "pending" : "passing";
}

/** The address of the last GitHub pull request `text` names. */
export function prAddressIn(text: string): string | undefined {
	return text.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g)?.at(-1);
}

type Output = { readonly code: number | null; readonly stdout: string; readonly stderr: string };

function git(cwd: string, args: readonly string[], timeoutMs = 15_000): Promise<Output> {
	return run("git", cwd, args, timeoutMs);
}

/** Runs git, refused in its own words unless it succeeds. */
async function must(cwd: string, args: readonly string[], timeoutMs: number): Promise<void> {
	const { code, stderr } = await git(cwd, args, timeoutMs);
	if (code !== 0) throw new Error(stderr.trim().split("\n").at(-1) || `git ended with code ${code}.`);
}

async function run(
	program: "git" | "gh",
	cwd: string,
	args: readonly string[],
	timeoutMs: number,
	signal?: AbortSignal,
): Promise<Output> {
	const { code, stdout, stderr } = await runProgram(program, args, {
		env: {
			...process.env,
			// An app started from the Dock has no Homebrew folder in its PATH.
			PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
			GIT_TERMINAL_PROMPT: "0",
			GH_PROMPT_DISABLED: "1",
			NO_COLOR: "1",
			LC_ALL: "C",
		},
		cwd,
		timeoutMs,
		maxBytes: 4 * 1024 * 1024,
		...(signal === undefined ? {} : { signal }),
		texts: {
			start: `${program} did not start.`,
			long: `${program} did not answer in time.`,
			much: `${program} printed too much.`,
			stopped: "Stopped.",
		},
	});
	return { code, stdout: stdout.toString("utf8"), stderr: stderr.toString("utf8") };
}

/** Where project `project` keeps its files and its threads' worktrees, on the machine Pi runs on. */
export function projectHome(project: string): { readonly files: string; readonly worktrees: string } {
	const home = join(homedir(), ".pi-projects", project);
	return { files: join(home, "files"), worktrees: join(home, "worktrees") };
}
