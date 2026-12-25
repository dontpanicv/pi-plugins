// The Overview's schedules: what starts by itself, when next, and Remove. The coordinator makes them when asked.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import styles from "./project.module.css";
import type { ProjectHeld } from "./project-settings.tsx";

export function ScheduledTab({ held }: { readonly held: ProjectHeld }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = held.can.edit;
	const { schedules } = held.data;
	if (schedules.length === 0) return <Text className={styles.quiet}>{t("noSchedules")}</Text>;
	return (
		<Stack align="stretch" gap="medium">
			{schedules.map(({ schedule, title, time, days, timezone, nextAt }) => (
				<div className={styles.schedule} data-project-schedule={schedule} key={schedule}>
					<div>
						<Text>{title}</Text>
						<Text className={styles.quiet}>
							{t("runs", days.length === 0 ? t("everyDay") : days.map(dayName).join(", "), time, timezone)}
						</Text>
						<Text className={styles.quiet}>
							{t(
								"next",
								new Date(nextAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
							)}
						</Text>
					</div>
					{edit === undefined ? null : (
						<Button
							aria-label={`${t("remove")}: ${title}`}
							hierarchy="tertiary"
							onClick={() => action.run((ctx) => edit.unschedule({ schedule }, ctx))}
						>
							{t("remove")}
						</Button>
					)}
				</div>
			))}
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** Day 1 to 7 (Monday first) as the reader writes it. 1 January 2024 was a Monday. */
function dayName(day: number): string {
	return new Date(Date.UTC(2024, 0, day)).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
}
