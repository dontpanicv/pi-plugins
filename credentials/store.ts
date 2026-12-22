// The kept credentials: a row per answered request with its session, its fields and when it goes, and its values as one
// secret in Pi's vault (`Secrets`: encrypted with the vault's key, never in this table). A credential goes when its
// session's agent forgets it or its time is up, whichever comes first; the routine deletes the secret, then the row.

import {
	arr,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	json,
	lte,
	method,
	obj,
	type PiRoamPrincipal,
	query,
	type RequestId,
	reportError,
	SessionId,
	str,
	type ThingId,
	until,
} from "@earendil-works/pi-roam/v1";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { CheckSchedule } from "@earendil-works/pi-roam/v1/server/providers";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { CredentialField, CredentialToolsKind } from "./contract.ts";
import { CREDENTIAL, Credential, CredentialId, Revealed, TypedValue } from "./own.ts";
import { credentialsPlugin } from "./plugin.ts";

/** The longest the routine sleeps while a credential is kept: a timer stands still while the machine sleeps. */
const CHECK_MS = 30_000;

/** The most credentials read at once: far more than a session keeps. */
const PAGE = 200;

const Rows = credentialsPlugin.table("credentials", {
	version: 1,
	columns: {
		credential: CredentialId,
		session: SessionId,
		fields: json(arr(CredentialField), { version: 1 }),
		token: str(),
		expiresAt: EpochMs,
	},
	key: ["credential"],
	indexes: { by_session: ["session"], by_expiry: ["expiresAt"] },
});

/** The kept credentials; it checks no caller. */
export const CredentialsStore = credentialsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Keeps `values` as credential `credential` of `session`, in place of any before. */
		keep: method(obj({ ...CREDENTIAL, session: SessionId, values: arr(TypedValue) })),
		list: method(obj({ session: SessionId }), arr(Credential)),
		reveal: method(obj({ session: SessionId }), arr(Revealed)),
		/** Deletes `session`'s credential `credential`; safe to repeat. */
		forget: method(obj({ session: SessionId, credential: CredentialId })),
	},
});

/** Serves `CredentialsStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		CredentialsStore,
		(_params, self) => {
			const rows = self.table(Rows);
			// The secrets are bound to the plugin's one thing in Pi, which stays as long as the plugin is there.
			const seed = self.get(OneThing, { kind: CredentialToolsKind.name }).thing;
			const thingNow = (ctx: Ctx<PiRoamPrincipal>): Promise<ThingId> => until(seed, (id) => id !== "", ctx);
			const schedule = new CheckSchedule();
			// Counts the credentials kept: one kept while a look reads the rows isn't in what it read, so it looks again.
			let keeps = 0;

			/** Deletes a row's secret, then the row (only while it still names that secret). */
			const drop = async (row: { credential: RequestId; token: string }, ctx: Ctx<PiRoamPrincipal>) => {
				const secrets = await ctx.get(Secrets, {});
				await secrets.remove({ thing: await thingNow(ctx), token: row.token }, ctx);
				await self.tx(async (tx) => {
					const now = await tx.get(rows, { credential: row.credential });
					if (now?.token === row.token) tx.delete(rows, { credential: row.credential });
				}, ctx);
			};
			const ofSession = (session: SessionId, ctx: Ctx<PiRoamPrincipal>) =>
				self.tx(async (tx) => {
					const mine = query(Rows).where((row) => eq(row.session, session));
					const now = epochNow();
					return (await tx.page(rows, mine, PAGE)).items.filter(({ expiresAt }) => expiresAt > now);
				}, ctx);
			/** Deletes what expired and sets the routine's next look. */
			const check = async (ctx: Ctx<PiRoamPrincipal>) => {
				try {
					const now = epochNow();
					const seen = keeps;
					const { expired, next } = await self.tx(async (tx) => {
						const byExpiry = query(Rows).orderBy((row) => row.expiresAt);
						const expired = await tx.page(
							rows,
							byExpiry.where((row) => lte(row.expiresAt, now)),
							PAGE,
						);
						const first = await tx.page(rows, byExpiry, 1);
						return { expired: expired.items, next: first.items[0]?.expiresAt };
					}, ctx);
					for (const row of expired) await drop(row, ctx);
					if (expired.length > 0 || keeps !== seen) schedule.dueIn(0);
					else schedule.dueIn(next === undefined ? Number.POSITIVE_INFINITY : Math.min(next - now, CHECK_MS));
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("credentials: deleting expired credentials failed", error, ctx);
					schedule.dueIn(CHECK_MS);
				}
			};
			/** Deletes secrets no row names: a stop between a secret's write and its row's. */
			const sweep = async (ctx: Ctx<PiRoamPrincipal>) => {
				try {
					const tokens = await self.tx(async (tx) => {
						const found: string[] = [];
						for await (const row of tx.rows(rows, query(Rows))) found.push(row.token);
						return found;
					}, ctx);
					await (await ctx.get(Secrets, {})).keepOnly({ thing: await thingNow(ctx), tokens }, ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("credentials: sweeping leftover secrets failed", error, ctx);
				}
			};
			// Keeps wait for the sweep: it would take a secret whose row isn't written yet.
			const swept = Promise.withResolvers<void>();
			schedule.dueIn(0);
			self.onLive(async (ctx) => {
				await sweep(ctx).finally(() => swept.resolve());
				await schedule.run(() => check(ctx), ctx);
			});
			return {
				keep: async ({ credential, session, fields, expiresAt, values }, ctx) => {
					await swept.promise;
					const thing = await thingNow(ctx);
					const secrets = await ctx.get(Secrets, {});
					const bytes = new TextEncoder().encode(JSON.stringify(values));
					const token = await secrets.put({ thing, value: bytes }, ctx).finally(() => bytes.fill(0));
					const before = await self.tx(async (tx) => {
						const before = await tx.get(rows, { credential });
						tx.put(rows, { credential, session, fields, token, expiresAt });
						return before?.token;
					}, ctx);
					if (before !== undefined) await secrets.remove({ thing, token: before }, ctx);
					keeps += 1;
					schedule.dueIn(0);
					return null;
				},
				list: async ({ session }, ctx) =>
					(await ofSession(session, ctx)).map(({ credential, fields, expiresAt }) => ({
						credential,
						fields,
						expiresAt,
					})),
				reveal: async ({ session }, ctx) => {
					const kept = await ofSession(session, ctx);
					if (kept.length === 0) return [];
					const thing = await thingNow(ctx);
					const secrets = await ctx.get(Secrets, {});
					return Promise.all(
						kept.map(async ({ credential, fields, expiresAt, token }) => ({
							credential,
							fields,
							expiresAt,
							// What `keep` wrote.
							values: await withSecret(
								secrets,
								{ thing, token },
								(bytes) => JSON.parse(new TextDecoder().decode(bytes)) as TypedValue[],
								ctx,
							),
						})),
					);
				},
				forget: async ({ session, credential }, ctx) => {
					const row = await self.tx((tx) => tx.get(rows, { credential }), ctx);
					if (row?.session === session) await drop(row, ctx);
					return null;
				},
			};
		},
		// Its calls carry values: none is traced.
		{ untraced: true },
	);
}
