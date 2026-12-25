// The Claude subscriptions this Pi is signed in to: every Anthropic model provider at Pi that signs in with an account
// (not an API key), its limits asked of Anthropic with that sign-in. The access token goes to Anthropic only and is
// never kept, logged or sent to a page.

import {
	BACKGROUND_CONTEXT,
	type Ctx,
	type EpochMs,
	type Host,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import type { InterfaceHolder } from "@earendil-works/pi-roam/v1/server";
import type { Limit, Subscription } from "./own.ts";
import { type ReadSubscriptions, TooSoon } from "./poll.ts";

/** What Claude Code's own `/usage` asks. Not a documented API: what it answers is read leniently. */
const USAGE = "https://api.anthropic.com/api/oauth/usage";

const HOUR = 3_600_000;
const SESSION_MS = 5 * HOUR;
const WEEK_MS = 7 * 24 * HOUR;

/** Reads the Claude subscriptions as the server (`host`), each provider held through `asProvider`. */
export function claudeReader(
	host: () => Host<PiRoamPrincipal>,
	asProvider: InterfaceHolder<typeof ModelProvider>,
): ReadSubscriptions {
	return (signal) =>
		host().root(
			async (ctx) => {
				const models = await ctx.get(SessionModels, { workspace: PI_WORKSPACE, agents: "new" });
				await until(models.complete, (complete) => complete, ctx);
				const rows = await models.list!({}, ctx);
				const read = await Promise.all(
					rows.map(async ({ provider, name }): Promise<Subscription[]> => {
						const token = await accessToken(
							await asProvider({ workspace: PI_WORKSPACE, thing: provider }, ctx),
							ctx,
						);
						if (token === undefined) return [];
						const limits = claudeLimits(await askUsage(token, signal));
						return [{ id: provider, name, limits, readAt: Date.now() as EpochMs, error: "" }];
					}),
				);
				return read.flat();
			},
			withAbortSignal(signal, BACKGROUND_CONTEXT),
		);
}

/** The access token of a provider signed in to an Anthropic account; none for any other provider. */
async function accessToken(
	held: Awaited<ReturnType<InterfaceHolder<typeof ModelProvider>>>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string | undefined> {
	const info = await until(held.info, () => true, ctx);
	if (info.providerType !== "anthropic" || info.method !== "oauth") return undefined;
	const { auth } = await held.authorize!({}, ctx);
	return auth.apiKey;
}

async function askUsage(token: string, signal: AbortSignal): Promise<unknown> {
	const response = await fetch(USAGE, {
		headers: { authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", accept: "application/json" },
		signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
	});
	if (response.status === 429) throw new TooSoon(Number(response.headers.get("retry-after")) * 1000 || 0);
	if (!response.ok) throw new Error(`Anthropic answered ${response.status}.`);
	return response.json();
}

/** Anthropic's answer as limits: the session's, the week's, then the week's of single models, the tightest first. */
export function claudeLimits(answer: unknown): Limit[] {
	const usage = record(answer);
	const session = limitOf("session", usage.five_hour, SESSION_MS);
	const week = limitOf("week", usage.seven_day, WEEK_MS);
	const models = Array.isArray(usage.limits)
		? usage.limits.map(record).flatMap((row) => {
				const model = record(record(row.scope).model).display_name;
				if (row.kind !== "weekly_scoped" || typeof model !== "string") return [];
				return limitOf(`week:${model}`, { utilization: row.percent, resets_at: row.resets_at }, WEEK_MS, model);
			})
		: [
				...limitOf("week:Opus", usage.seven_day_opus, WEEK_MS, "Opus"),
				...limitOf("week:Sonnet", usage.seven_day_sonnet, WEEK_MS, "Sonnet"),
			];
	return [...session, ...week, ...models.sort((a, b) => a.left - b.left)];
}

function limitOf(id: string, value: unknown, lengthMs: number, model = ""): Limit[] {
	const { utilization, resets_at: resets } = record(value);
	if (typeof utilization !== "number") return [];
	const resetsAt = (typeof resets === "string" ? Date.parse(resets) || 0 : 0) as EpochMs;
	return [{ id, left: Math.min(100, Math.max(0, 100 - utilization)), resetsAt, lengthMs, model }];
}

/** `value` as an object to read fields of; an empty one when it is none. */
function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}
