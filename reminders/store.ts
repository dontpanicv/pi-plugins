// The waiting reminders of every session, and the routine that delivers each once it is due: an input in front of its
// session's main conversation, which starts a run (or steers the one under way) and starts the session's worker when it
// isn't running. A row goes only once its reminder was placed, and a placement is made once per reminder id, so a
// restart in between repeats nothing; one due while Pi was off comes at the next start, saying when it was due.

import {
	arr,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	int,
	invalid,
	lte,
	method,
	obj,
	type PiRoamPrincipal,
	query,
	reportError,
	SessionId,
	str,
	uuidv7,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { CheckSchedule } from "@earendil-works/pi-roam/v1/server/providers";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { Reminder, ReminderId } from "./own.ts";
import { remindersPlugin } from "./plugin.ts";
import { shown } from "./times.ts";

/** The most reminders waiting in one session. */
const REMINDERS_MAX = 100;

/** The longest the routine sleeps while a reminder waits: a timer stands still while the machine sleeps. */
const CHECK_MS = 30_000;

/** How long one delivery may take (it may start the session's worker). */
const DELIVERY_MS = 60_000;

/** How often a delivery is tried (a minute further apart each time) before the reminder is dropped: its session is gone. */
const TRIES = 5;

const Rows = remindersPlugin.table("reminders", {
	version: 1,
	columns: { reminder: ReminderId, session: SessionId, dueAt: EpochMs, note: str(), nextTry: EpochMs, tries: int() },
	key: ["reminder"],
	indexes: { by_session: ["session", "dueAt"], by_try: ["nextTry"] },
});

/** The waiting reminders; it checks no caller. */
export const RemindersStore = remindersPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		set: method(obj({ session: SessionId, dueAt: EpochMs, note: str() }), Reminder),
		list: method(obj({ session: SessionId }), arr(Reminder)),
		cancel: method(obj({ session: SessionId, reminder: ReminderId }), bool()),
	},
});

/** Serves `RemindersStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(RemindersStore, (_params, self) => {
		const rows = self.table(Rows);
		const runtime = self.registry(ServerRuntime);
		const schedule = new CheckSchedule();
		// Counts the reminders set: one set while a look reads the rows isn't in what it read, so it looks again.
		let sets = 0;
		const waiting = (session: SessionId) =>
			query(Rows)
				.where((row) => eq(row.session, session))
				.orderBy((row) => row.dueAt);
		/** Delivers what is due and sets the routine's next look. */
		const check = async (ctx: Ctx<PiRoamPrincipal>) => {
			try {
				const now = epochNow();
				const seen = sets;
				const { due, next } = await self.tx(async (tx) => {
					const byTry = query(Rows).orderBy((row) => row.nextTry);
					const due = await tx.page(
						rows,
						byTry.where((row) => lte(row.nextTry, now)),
						50,
					);
					const first = await tx.page(rows, byTry, 1);
					return { due: due.items, next: first.items[0]?.nextTry };
				}, ctx);
				if (due.length === 0) {
					// Nothing waits: `set` wakes the routine.
					if (sets !== seen) schedule.dueIn(0);
					else schedule.dueIn(next === undefined ? Number.POSITIVE_INFINITY : Math.min(next - now, CHECK_MS));
					return;
				}
				await Promise.all(
					due.map(async (row) => {
						const placed = await delivered(runtime.value, row, ctx);
						ctx.abortSignal?.throwIfAborted();
						await self.tx(async (tx) => {
							if (placed || row.tries + 1 >= TRIES) tx.delete(rows, { reminder: row.reminder });
							else {
								const tries = row.tries + 1;
								tx.update(
									rows,
									{ reminder: row.reminder },
									{ tries, nextTry: (now + tries * 60_000) as EpochMs },
								);
							}
						}, ctx);
					}),
				);
				schedule.dueIn(0);
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				reportError("reminders: a look at the due reminders failed", error, ctx);
				schedule.dueIn(CHECK_MS);
			}
		};
		schedule.dueIn(0);
		self.onLive((ctx) => schedule.run(() => check(ctx), ctx));
		return {
			set: async ({ session, dueAt, note }, ctx) => {
				const reminder = uuidv7() as ReminderId;
				await self.tx(async (tx) => {
					if ((await tx.page(rows, waiting(session), REMINDERS_MAX)).items.length === REMINDERS_MAX)
						throw invalid(
							"args",
							`reminders: ${REMINDERS_MAX} are waiting in this session already: cancel some first`,
						);
					tx.put(rows, { reminder, session, dueAt, note, nextTry: dueAt, tries: 0 });
				}, ctx);
				sets += 1;
				schedule.dueIn(0);
				return { reminder, dueAt, note };
			},
			list: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const { items } = await tx.page(rows, waiting(session), REMINDERS_MAX);
					return items.map(({ reminder, dueAt, note }) => ({ reminder, dueAt, note }));
				}, ctx),
			cancel: ({ session, reminder }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(rows, { reminder }))?.session !== session) return false;
					tx.delete(rows, { reminder });
					return true;
				}, ctx),
		};
	});
}

/** Places a due reminder in front of its session's agent; answers whether it was placed (a failure is reported). */
async function delivered(
	runtime: ServerRuntime,
	{ reminder, session, dueAt, note }: { reminder: ReminderId; session: SessionId; dueAt: number; note: string },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<boolean> {
	try {
		await runtime.host.root(
			async (root) =>
				(await root.get(SessionControl, { session })).send(
					{
						text: `The reminder you set for ${shown(dueAt, HOME)} is due. Your note:\n\n${note}`,
						author: { kind: "plugin", plugin: remindersPlugin.name, name: "Reminder" },
						requestId: reminder,
						whenBusy: "steer",
					},
					root,
				),
			withAbortSignal(AbortSignal.timeout(DELIVERY_MS), ctx),
		);
		return true;
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		reportError(`reminders: ${reminder} couldn't be placed in session ${session}`, error, ctx);
		return false;
	}
}

/** The time zone of the machine Pi runs on. */
const HOME = Temporal.Now.timeZoneId();
