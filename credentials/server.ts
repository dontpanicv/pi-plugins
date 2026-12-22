// The credentials on the server: the store, the form a person saves through, what a session's worker reaches of its
// own session's credentials, the request's type, and the tools kind's switches.

import {
	allow,
	constant,
	defineFacet,
	deny,
	type EpochMs,
	epochNow,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	Request,
	type Static,
	sessionOf,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { CREDENTIAL_SWITCHES, type CredentialField, CredentialRequest, CredentialToolsKind } from "./contract.ts";
import { CredentialForm, SessionCredentials, type TypedValue } from "./own.ts";
import { credentialsPlugin } from "./plugin.ts";
import { CredentialsStore, serveStore } from "./store.ts";

/** The credential tools' switches, a value per thing. */
const Switches = credentialsPlugin.thingValue(CredentialToolsKind, "switches", switchesValue(CREDENTIAL_SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [CredentialRequest]);
	serveToolSwitches(host, CredentialToolsKind, CREDENTIAL_SWITCHES, Switches);
	serveStore(host);
	host.serve(
		CredentialForm,
		(_params, _principal, _admitted, self) => {
			const store = self.get(CredentialsStore, {});
			return {
				save: async ({ request, values }, ctx) => {
					// Read and answered as the person: Things decides whether they may, here and at the answer.
					const asked = await ctx.get(Request, { request });
					const view = await asked.read?.({}, ctx);
					if (view === undefined || view.type !== CredentialRequest.name)
						throw invalid("args", "credentials: not a credential request");
					if (!view.canAnswer || view.outcome !== null)
						throw forbidden("credentials: this request takes no answer from you now");
					// The request's input as Things checked it at the raise.
					const { fields, minutes } = view.input as Static<typeof CredentialRequest.input>;
					checkValues(fields, values);
					// Raised in its session: the tool gives no other place.
					const session = sessionOf(view.workspace);
					const expiresAt = (epochNow() + minutes * 60_000) as EpochMs;
					await store.keep({ credential: request, session, fields, expiresAt, values }, ctx);
					try {
						await asked.answer!({ answer: {} }, ctx);
					} catch (error) {
						await store.forget({ session, credential: request }, ctx);
						throw error;
					}
					return null;
				},
			};
		},
		{ admit: peopleOnly, untraced: true },
	);
	host.serve(
		SessionCredentials,
		(_params, _principal, { session }, self) => {
			const store = self.get(CredentialsStore, {});
			return {
				list: (_args, ctx) => store.list({ session }, ctx),
				reveal: (_args, ctx) => store.reveal({ session }, ctx),
				forget: ({ credential }, ctx) => store.forget({ session, credential }, ctx),
			};
		},
		{ admit: workerOnly, untraced: true },
	);
});

/** Refuses values that don't answer each of `fields` once; its words name fields, never a value. */
function checkValues(fields: readonly CredentialField[], values: readonly TypedValue[]): void {
	const names = new Set(values.map(({ name }) => name));
	if (names.size !== values.length || names.size !== fields.length || fields.some(({ name }) => !names.has(name)))
		throw invalid("args", "credentials: give each field one value");
	if (values.some(({ value }) => value.includes("\0")))
		throw invalid("args", "credentials: a value can't hold a NUL character");
}

/** Admits a person. */
function peopleOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(principal.kind === "person" ? allow({}) : deny("credentials: people only"));
}

/** Admits a session's worker with its session, nobody else. */
function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker"
			? allow({ session: principal.session })
			: deny("credentials: a session's agents only"),
	);
}
