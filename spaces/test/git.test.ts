// Worktrees against real git: a thread's own checkout at the folder's place in the repository, from the remote's
// default branch; removal keeps uncommitted work.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { addWorktree, removeWorktree, repositoryOf } from "../git.ts";

let root: string;
let repository: string;
const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "projects-git-")));
	repository = join(root, "repo");
	mkdirSync(join(repository, "app"), { recursive: true });
	git(repository, "init", "-q", "-b", "main");
	git(repository, "config", "user.email", "t@example.com");
	git(repository, "config", "user.name", "T");
	writeFileSync(join(repository, "app", "a.txt"), "one");
	git(repository, "add", ".");
	git(repository, "commit", "-qm", "one");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const add = (over: Partial<Parameters<typeof addWorktree>[0]> = {}) =>
	addWorktree({
		repository,
		folder: join(repository, "app"),
		under: join(root, "trees"),
		title: "Fix login",
		id: "abc123",
		base: undefined,
		...over,
	});

it("works at the same place below its own root, on its own branch", async () => {
	assert.equal(await repositoryOf(join(repository, "app")), repository);
	assert.equal(await repositoryOf(root), undefined);
	writeFileSync(join(repository, "app", "a.txt"), "not committed");
	const tree = await add();
	assert.equal(tree.folder, join(root, "trees", "fix-login-abc123", "app"));
	assert.equal(git(tree.folder, "branch", "--show-current"), "thread/fix-login-abc123");
	assert.equal(git(tree.folder, "status", "--porcelain"), "");
	assert.equal(git(repository, "branch", "--show-current"), "main");
});

it("starts from the remote's default branch, not from what is checked out", async () => {
	const remote = join(root, "remote.git");
	git(root, "clone", "-q", "--bare", repository, remote);
	git(repository, "remote", "add", "origin", remote);
	git(repository, "checkout", "-qb", "side");
	git(repository, "commit", "-q", "--allow-empty", "-m", "side work");
	const tree = await add();
	assert.equal(tree.base, "origin/main");
	assert.equal(git(tree.folder, "log", "-1", "--format=%s"), "one");
	assert.equal(git((await add({ id: "b", base: "side" })).folder, "log", "-1", "--format=%s"), "side work");
});

it("says why there is none, and takes no option for a branch", async () => {
	await assert.rejects(add({ base: "no-such" }), /no-such/);
	await assert.rejects(add({ base: "--help" }), /is no branch/);
});

it("removes a clean worktree and leaves one with uncommitted work, the branch always", async () => {
	const tree = await add();
	writeFileSync(join(tree.root, "new.txt"), "x");
	await removeWorktree(repository, tree.root);
	assert.ok(existsSync(tree.root));
	rmSync(join(tree.root, "new.txt"));
	await removeWorktree(repository, tree.root);
	assert.ok(!existsSync(tree.root));
	assert.match(git(repository, "branch"), /thread\/fix-login-abc123/);
});
