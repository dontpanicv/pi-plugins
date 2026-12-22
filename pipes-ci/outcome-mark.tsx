// How a run or a job stands, as a small mark: an icon once it ended, a dot while it goes on.

import { ErrorIcon, StopCircleIcon, TaskAltIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./ci.module.css";
import { messages } from "./messages.ts";
import type { Outcome } from "./own.ts";

/** The mark of `outcome`, named for a screen reader. */
export function OutcomeMark({ outcome }: { readonly outcome: Outcome }) {
	const { t } = useMessages(messages);
	return (
		<span aria-label={t(outcome)} className={styles.mark} data-outcome={outcome} role="img" title={t(outcome)}>
			<Shape outcome={outcome} />
		</span>
	);
}

function Shape({ outcome }: { readonly outcome: Outcome }) {
	switch (outcome) {
		case "passed":
			return <TaskAltIcon />;
		case "failed":
			return <ErrorIcon />;
		case "cancelled":
		case "skipped":
			return <StopCircleIcon />;
		default:
			return <span className={styles.dot} />;
	}
}
