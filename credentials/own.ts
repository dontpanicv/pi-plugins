// What the plugin's own facets share: the object a person's form saves through, and the one a session's worker uses the
// session's credentials through. A value crosses only these two, never a tool's arguments or answer.

import {
	arr,
	EpochMs,
	method,
	obj,
	type RequestId,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { CredentialField, FIELDS_MAX, VariableName } from "./contract.ts";
import { credentialsPlugin } from "./plugin.ts";

/** A kept credential's id: its request's. */
export const CredentialId = str<RequestId>();

/** The longest value a field takes, in characters. */
export const VALUE_MAX = 16_000;

/** A typed value, by its field's variable. */
export const TypedValue = obj({ name: VariableName, value: str({ min: 1, max: VALUE_MAX }) });

/** A typed value (see `TypedValue`). */
export type TypedValue = Static<typeof TypedValue>;

/** A kept credential's members but its values. */
export const CREDENTIAL = { credential: CredentialId, fields: arr(CredentialField), expiresAt: EpochMs };

/** A kept credential without its values. */
export const Credential = obj(CREDENTIAL);

/** A kept credential without its values (see `Credential`). */
export type Credential = Static<typeof Credential>;

/** A kept credential with its values: for a session's worker, to run a command with. */
export const Revealed = obj({ ...CREDENTIAL, values: arr(TypedValue) });

/** A kept credential with its values (see `Revealed`). */
export type Revealed = Static<typeof Revealed>;

/** Saves what a person typed in a request's form, and answers the request as them. People only. */
export const CredentialForm = credentialsPlugin.remote("form", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		save: method(obj({ request: CredentialId, values: arr(TypedValue, { min: 1, max: FIELDS_MAX }) })),
	},
});

/** The calling session's credentials (its worker only: an agent reaches no other session's). */
export const SessionCredentials = credentialsPlugin.remote("session-credentials", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		/** The kept ones, without values. */
		list: method(obj({}), arr(Credential)),
		/** The kept ones with their values. */
		reveal: method(obj({}), arr(Revealed)),
		/** Deletes one; safe to repeat. */
		forget: method(obj({ credential: CredentialId })),
	},
});
