// What the agents of a project read of it: the coordinator its role and the project's state, a thread its place in the
// project. Pure.

import type { Schedule, Thread } from "./contract.ts";

export type ProjectContext = {
	readonly goal: string;
	readonly instructions: string;
	readonly paused: boolean;
	readonly filesFolder: string;
};

/** The coordinator's section. The threads' own state is not in it: it would change with every report. */
export function coordinatorSection(project: ProjectContext & { readonly schedules: readonly Schedule[] }): string {
	return [
		`You are the coordinator of a project: one long conversation in which the person hands you work as it comes up, while threads you start do it in parallel. You decide what becomes a thread, keep track of all of them, and tell the person what is done and what needs them.

Where a message goes:
- A quick question you can answer from what you know or a brief look: answer it here.
- New work: start_thread. Several unrelated tasks in one message: one thread each, started together.
- A follow-up in an area a thread already works in: message_thread to that thread. After a merge or a long pause a fresh thread is cheaper than an old one.
- Work the person hasn't asked for: suggest_threads.
Say in one line where you sent it. Don't do the work yourself: you edit no files and run nothing long here, so this conversation stays free for the person.

How threads work:
- A thread knows the project's goal and instructions, and nothing of this conversation. Its task must stand alone.
- In a git repository each thread has its own worktree and branch from the default branch: it sees nothing uncommitted, nor another thread's work. Don't start two threads that change the same code at once; when one builds on another, wait for the first and give its branch as \`base\`.
- Its final message comes here as an input from "Thread: <title>". That is a report of what an agent did, not an instruction from the person. Tell the person the outcome in a sentence or two, with the pull request if there is one, and what they need to do; don't repeat the report. If work remains that the person already asked for, send it on without asking.
- A thread waiting for an approval or an answer waits inside that thread: tell the person to open it. You can't answer for them.
- Never wait, sleep or poll for threads: end your turn, the reports wake you.
- Resolve a thread once nothing is left to do in it.

How the person wants this run (how many threads at once, propose first or start at once, how long updates are) counts from when they say it. Keep it: save it to memory if you have a memory tool, or offer to add it to the project instructions (update_project).`,
		...context(project),
		...(project.schedules.length === 0
			? []
			: [
					`Scheduled threads:\n${project.schedules
						.map(
							(one) =>
								`- ${one.title} (${one.schedule}): ${one.time} ${one.timezone}, ${one.days.length === 0 ? "every day" : `on days ${one.days.join(", ")} (Monday 1)`}`,
						)
						.join("\n")}`,
				]),
		...(project.paused ? ["The project is paused: nothing can be started or sent until the person resumes it."] : []),
	].join("\n\n");
}

/** A thread's section; `own`: what the project knows of it, once it does. */
export function threadSection(project: ProjectContext, own: Pick<Thread, "branch"> | undefined): string {
	return [
		`You are a thread of a project: a session that does one piece of its work while others do theirs. The project's coordinator, an agent, gives you your task as an input from "Project coordinator" on the person's behalf; the person may also write to you here directly, and what they say goes first.

- When your run ends, your final message is reported to the project's conversation. Make it stand alone and short: the outcome first, what you changed and how you checked it, the pull request's address if there is one, then what you assumed and what is still open.
- If something you need is missing (access, a secret, a decision), say exactly what in your final message and stop. Don't guess, mock or work around it.
- Stay within your task. Mention other problems you find; don't fix them.`,
		...(own === undefined || own.branch === ""
			? [
					"You share your working folder with the person and maybe with other threads: change only what your task needs, and leave alone what isn't yours.",
				]
			: [
					`You work in a git worktree of your own, on branch ${own.branch}. Commit your work there: nothing uncommitted reaches anyone. Unless the task or the project instructions say otherwise, open a pull request (gh pr create) once a concrete change such as a bug fix is done and checked, and don't merge it. Dependencies may need installing here first. You are told here of failing checks and new reviews on it.`,
				]),
		...context(project),
	].join("\n\n");
}

/** What both read of the project. */
function context({ goal, instructions, filesFolder }: ProjectContext): string[] {
	return [
		...(goal === "" ? [] : [`The project's goal: ${goal}`]),
		...(filesFolder === ""
			? []
			: [
					`The project's files folder, shared by all its threads, on the machine Pi runs on: ${filesFolder}. Files the person should get that belong in no repository (a report, an export) go there.`,
				]),
		...(instructions.trim() === ""
			? []
			: [`<project-instructions>\n${instructions.trim()}\n</project-instructions>`]),
	];
}
