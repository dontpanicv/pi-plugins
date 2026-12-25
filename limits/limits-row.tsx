// The limits' row: per subscription its mark and a thin bar per limit. A bar's fill is what is left of the limit, its
// notch how much of the limit's time is left: a fill past the notch lasts to the reset, one short of it is used too
// fast, the missing piece drawn in the warning colour. Hovering or pressing the row says the same in words.

import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { Popover, useHeld, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { type CSSProperties, useEffect, useState } from "react";
import styles from "./limits.module.css";
import { messages } from "./messages.ts";
import { type Limit, Limits, type Subscription } from "./own.ts";
import { duration, type Pace, paceOf } from "./pace.ts";

const NO_PARAMS = {};
const READ = ["subscriptions"] as const;

/** The most bars a subscription has in the row; its other limits show with the words. */
const BARS = 3;

/** The row, for an owner with a subscription; `compact` in the collapsed sidebar. */
export function LimitsRow({ compact }: { readonly compact: boolean }) {
	const me = useMe();
	return me?.kind === "person" && me.owner ? <OwnersRow compact={compact} /> : null;
}

function OwnersRow({ compact }: { readonly compact: boolean }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Limits, NO_PARAMS, READ);
	const now = useNow();
	const subscriptions = hold.kind === "ready" ? hold.held.data.subscriptions : [];
	if (subscriptions.length === 0) return null;
	const names = subscriptions.map(({ name, limits }) => {
		const left = limits.map((limit) => paceOf(limit, now).left);
		return left.length === 0 ? name : t("nameLeft", name, Math.round(Math.min(...left)));
	});
	return (
		<Popover.Root>
			<Popover.Trigger
				aria-label={t("summary", names.join(", "))}
				className={styles.row}
				data-compact={compact ? "" : undefined}
				data-limits=""
				openOnHover
			>
				{subscriptions.map((subscription) => (
					<span
						className={styles.subscription}
						data-stale={subscription.error === "" ? undefined : ""}
						key={subscription.id}
					>
						{compact ? null : <Mark />}
						<span className={styles.bars}>
							{subscription.limits.length === 0 ? <span className={styles.bar} /> : null}
							{subscription.limits.slice(0, BARS).map((limit) => (
								<Bar key={limit.id} pace={paceOf(limit, now)} />
							))}
						</span>
					</span>
				))}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side={compact ? "inline-end" : "top"} sideOffset={8}>
					<Popover.Popup className={styles.details} data-limits-details="">
						{subscriptions.map((subscription) => (
							<Details key={subscription.id} now={now} subscription={subscription} />
						))}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** A limit's bar (see the file's head). */
function Bar({ pace: { left, time, standing } }: { readonly pace: Pace }) {
	return (
		<span
			className={styles.bar}
			data-low={left < 10 ? "" : undefined}
			data-standing={standing}
			style={{ "--left": `${left}%`, "--time": `${time ?? 0}%` } as CSSProperties}
		>
			<span className={styles.fill} />
			{standing === "over" ? <span className={styles.missing} /> : null}
			{time === undefined ? null : <span className={styles.notch} />}
		</span>
	);
}

/** A subscription in words. */
function Details({ subscription, now }: { readonly subscription: Subscription; readonly now: number }) {
	return (
		<section className={styles.section}>
			<h2 className={styles.name}>
				<Mark />
				{subscription.name}
			</h2>
			{subscription.limits.map((limit) => (
				<LimitDetails key={limit.id} limit={limit} now={now} />
			))}
			{subscription.error === "" ? null : <p className={styles.error}>{subscription.error}</p>}
		</section>
	);
}

function LimitDetails({ limit, now }: { readonly limit: Limit; readonly now: number }) {
	const { t } = useMessages(messages);
	const pace = paceOf(limit, now);
	const { left, time, standing, outAt } = pace;
	const apart = Math.round(Math.abs(left - (time ?? left)));
	const said = { spare: () => t("spare", apart), on: () => t("on"), over: () => t("over", apart), none: () => "" };
	return (
		<div className={styles.limit}>
			<span className={styles.line}>
				<span>{useLimitName(limit)}</span>
				<span>{t("left", Math.round(left))}</span>
			</span>
			<Bar pace={pace} />
			<span className={`${styles.line} ${styles.facts}`}>
				<span>{time === undefined ? t("unused") : t("resets", duration(limit.resetsAt - now))}</span>
				<span data-standing={standing}>{said[standing]()}</span>
			</span>
			{outAt === undefined ? null : (
				<span className={styles.facts} data-standing="over">
					{t("out", duration(outAt - now))}
				</span>
			)}
		</div>
	);
}

const HOUR = 3_600_000;

/** A limit's name by how long it runs, and its model. */
function useLimitName({ lengthMs, model }: Limit): string {
	const { t } = useMessages(messages);
	const hours = Math.round(lengthMs / HOUR);
	if (model !== "") return t("weekOf", model);
	if (hours === 0) return t("limit");
	if (hours === 7 * 24) return t("week");
	return hours < 48 ? t("hours", hours) : t("days", Math.round(hours / 24));
}

const ANTHROPIC = builtInKindOf("anthropic")!.name;

function Mark() {
	return <ProviderMark kind={ANTHROPIC} size="1rem" />;
}

/** The time, told again every half a minute. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}
