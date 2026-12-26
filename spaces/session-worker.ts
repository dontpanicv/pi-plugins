// The worker's side of what the server asks for (`SessionWorker`), and the end of questions answered in the chat.

import {
	allow,
	type Context,
	type Ctx,
	constant,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	type SessionId,
	SessionRequests,
	SessionRequestWrites,
	sleep,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId, inputAuthor, inputDraft } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Report } from "./contract.ts";
import { SessionWorker } from "./own.ts";
import { spacesPlugin } from "./plugin.ts";
import { QuestionsAsked } from "./questions.ts";

/** How far back an input after a question is looked for: it is among the newest entries, or nobody answered. */
const LOOKED_AT = 100;

/** Serves `SessionWorker` on a session's worker `host`. */
export function serveSessionWorker(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		SessionWorker,
		({ session }, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			/** The session's main conversation, once the harness is open. */
			const mainNow = async (ctx: Context) => {
				const open = (await until(harness, (value) => value !== undefined, ctx)) as OpenHarness;
				const known = await until(settings, (value) => value?.known === true, ctx);
				if (known?.known !== true) throw new Error("spaces: the session's work ended");
				const found = await open.durable.conversation(conversationId(known.main), ctx);
				if (found === undefined) throw new Error("spaces: no main conversation here");
				return found;
			};
			return {
				asking: async (_args, ctx) => {
					const { items } = await (await mainNow(ctx)).entries({ order: "descending" }, LOOKED_AT, undefined, ctx);
					await closeAnswered(session, answeredAt(items), ctx);
					const requests = await ctx.get(SessionRequests, { session });
					return (await requests.page({ closed: false, limit: 1 }, ctx)).rows.length > 0;
				},
				place: async ({ id, name, text, report }, ctx) => {
					// As the harness writes an input of a plugin's, but a write: it starts no run, and one under way reads it at
					// its next step.
					const author = { kind: "plugin", plugin: spacesPlugin.name, name } as const;
					const { content, entry } = inputDraft(author, text, [], { kind: Report.kind, data: report });
					await (await mainNow(ctx)).submit(
						{
							type: "write",
							requestId: `spaces:${id}`,
							entry: { ...entry, model: [{ role: "user", content, timestamp: Date.now() }] },
						},
						ctx,
					);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("spaces: the server only")),
		},
	);
}

/** When someone who may answer a question here last wrote: a person, or the Space its thread; 0: nobody did. */
export function answeredAt(newestFirst: readonly EntryRecord[]): number {
	const answer = newestFirst.find((entry) => {
		const author = inputAuthor(entry);
		return author?.kind === "person" || (author?.kind === "plugin" && author.plugin === spacesPlugin.name);
	});
	const message = answer?.model?.[0];
	return message !== undefined && "timestamp" in message ? message.timestamp : 0;
}

/** How long an answer sent with the form may take to close its own questions, with what was picked. */
const FORM_MS = 3000;

/** Withdraws the questions raised before `at`: a message since then answered them, whatever it said. */
export async function closeAnswered(session: SessionId, at: number, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	if (at === 0) return;
	const requests = await ctx.get(SessionRequests, { session });
	for (;;) {
		const { rows } = await requests.page({ closed: false, limit: 100 }, ctx);
		const left = rows.filter(({ type, raisedAt }) => type === QuestionsAsked.name && raisedAt < at);
		if (left.length === 0) return;
		if (Date.now() - at >= FORM_MS) {
			const writes = await ctx.get(SessionRequestWrites, { session });
			for (const { request } of left) await writes.withdraw({ request }, ctx);
			return;
		}
		await sleep(100, ctx);
	}
}
