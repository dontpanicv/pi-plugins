// What the plugin's facets share: the repository and project it is for, a run as the page shows it, and `PipesCi`, the
// object the page follows. The runs come from the owner's GitHub login, so only an owner holds it.

import { arr, bool, EpochMs, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { pipesCiPlugin } from "./plugin.ts";

/** The GitHub repository whose runs show. */
export const REPOSITORY = "meiroio/pipes";

/** The Pipes project: the CI pane opens by itself in its sessions. */
export const PIPES_PROJECT: string = "01a299fd-53fd-7251-878e-177f5cd7a230";

/** How a run or a job stands. */
export const Outcome = oneOf("running", "queued", "waiting", "passed", "failed", "cancelled", "skipped");

/** How a run or a job stands (see `Outcome`). */
export type Outcome = Static<typeof Outcome>;

/** One job of a run. */
export const Job = obj({ id: str(), name: str(), outcome: Outcome, url: str() });

/** One job of a run (see `Job`). */
export type Job = Static<typeof Job>;

/** One workflow run; `endedAt` is its last change, `jobs` are read for active and failed runs only. */
export const Run = obj({
	id: str(),
	title: str(),
	workflow: str(),
	branch: str(),
	outcome: Outcome,
	startedAt: EpochMs,
	endedAt: EpochMs,
	url: str(),
	jobs: arr(Job),
});

/** One workflow run (see `Run`). */
export type Run = Static<typeof Run>;

/** The newest runs, newest first (`loaded`: read at least once), and why the last read failed (`""`: it didn't). */
export const CiState = obj({ loaded: bool(), runs: arr(Run), error: str() });

/** The newest runs (see `CiState`). */
export type CiState = Static<typeof CiState>;

/** Whether a run or a job has not ended yet. */
export function isActive({ outcome }: { readonly outcome: Outcome }): boolean {
	return outcome === "running" || outcome === "queued" || outcome === "waiting";
}

/** The repository's CI, read again and again while someone holds it. */
export const PipesCi = pipesCiPlugin.remote("ci", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { ci: CiState },
});
