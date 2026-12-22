// The CI pane: the runs going on now with their unfinished and failed jobs, then the history. Each run and job opens on
// GitHub.

import { ErrorLine, NotAvailable, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import styles from "./ci.module.css";
import { messages } from "./messages.ts";
import { OutcomeMark } from "./outcome-mark.tsx";
import { isActive, type Job, PipesCi, type Run } from "./own.ts";

const NO_PARAMS = {};
const READ = ["ci"] as const;

/** The pane (see the file's head). */
export function CiPane() {
	const { t } = useMessages(messages);
	const hold = useHeld(PipesCi, NO_PARAMS, READ);
	if (hold.kind === "loading") return null;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	const { loaded, runs, error } = hold.held.data.ci;
	if (!loaded) return null;
	const active = runs.filter(isActive);
	const ended = runs.filter((run) => !isActive(run));
	return (
		<div className={styles.pane} data-pipes-ci="">
			<ErrorLine text={error === "" ? undefined : error} />
			{active.length === 0 ? null : <Runs runs={active} title={t("now")} />}
			{ended.length === 0 ? null : <Runs runs={ended} title={t("history")} />}
			{runs.length === 0 && error === "" ? <p className={styles.empty}>{t("empty")}</p> : null}
		</div>
	);
}

function Runs({ title, runs }: { readonly title: string; readonly runs: readonly Run[] }) {
	return (
		<section>
			<h2 className={styles.heading}>{title}</h2>
			<ul className={styles.list}>
				{runs.map((run) => (
					<RunRow key={run.id} run={run} />
				))}
			</ul>
		</section>
	);
}

function RunRow({ run }: { readonly run: Run }) {
	const { t } = useMessages(messages);
	const active = isActive(run);
	const jobs = run.jobs.filter((job) => job.outcome === "failed" || job.outcome === "running");
	const done = run.jobs.filter((job) => !isActive(job)).length;
	return (
		<li data-pipes-ci-run={run.id}>
			<a className={styles.run} href={run.url} rel="noreferrer" target="_blank">
				<OutcomeMark outcome={run.outcome} />
				<span className={styles.words}>
					<span className={styles.title}>{run.title}</span>
					<span className={styles.facts}>
						<span>{run.workflow}</span>
						<span className={styles.branch}>{run.branch}</span>
						{active ? (
							run.jobs.length === 0 ? null : (
								<span>{t("jobsDone", done, run.jobs.length)}</span>
							)
						) : (
							<span>{duration(run.endedAt - run.startedAt)}</span>
						)}
					</span>
				</span>
				<TimeAgo at={run.startedAt} className={styles.time} />
			</a>
			{jobs.length === 0 ? null : (
				<ul className={styles.jobs}>
					{jobs.map((job) => (
						<JobRow job={job} key={job.id} />
					))}
				</ul>
			)}
		</li>
	);
}

function JobRow({ job }: { readonly job: Job }) {
	return (
		<li>
			<a className={styles.job} href={job.url} rel="noreferrer" target="_blank">
				<OutcomeMark outcome={job.outcome} />
				<span className={styles.title}>{job.name}</span>
			</a>
		</li>
	);
}

/** `ms` as hours and minutes, or minutes and seconds. */
export function duration(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / 1000));
	const minutes = Math.floor(seconds / 60);
	if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
	return minutes === 0 ? `${seconds}s` : `${minutes}m ${seconds % 60}s`;
}
