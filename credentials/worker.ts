// The agents' credential tools (`vojtech__credentials__tools__ask`, `__run`, `__list`, `__forget`), and the hook that masks
// the credentials in every tool's result (`masking.ts`). A credential's values reach the agents' machine only as a
// command's environment variables; no tool takes or answers one.

import {
	arr,
	bool,
	contribute,
	defineFacet,
	described,
	int,
	invalid,
	num,
	obj,
	opt,
	SessionRequestReceipt,
	str,
} from "@earendil-works/pi-roam/v1";
import { chord, raiseAsAgents } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	HarnessPlugins,
	switchedTools,
	switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	ASK_TOOL,
	CREDENTIAL_SWITCHES,
	CredentialRequest,
	CredentialToolsKind,
	FIELDS_MAX,
	FORGET_TOOL,
	KEEP_MINUTES,
	KEEP_MINUTES_MAX,
	LIST_TOOL,
	RUN_TOOL,
	VariableName,
} from "./contract.ts";
import { Masking } from "./masking.ts";
import { CredentialId, SessionCredentials } from "./own.ts";
import { credentialsPlugin } from "./plugin.ts";

/** Where a credential's id comes from, as the tools' descriptions say it. */
const CREDENTIAL_FROM = `the \`request\` ${ASK_TOOL} answered, or \`credential\` from ${LIST_TOOL}`;

export default defineFacet((host, self) => {
	const masking = new Masking();
	contribute(host, credentialsPlugin.id("masking"), (part) => {
		part.contribute(HarnessPlugins, [masking.extension]);
	});
	switchedTools(self, CredentialToolsKind, [askTool(), runTool(masking), listTool(), forgetTool(masking)]);
	switchesTools(self, CredentialToolsKind, {
		description:
			"Credentials: ask a person securely for a password, token or key and use it in commands without seeing it. " +
			"Never ask for one in chat.",
		instructions:
			"ask, end your turn, and once the notice says `resolved` run commands with the credential: its values are " +
			"environment variables there. Never print, encode or store a value; forget the credential once done.",
		names: CREDENTIAL_SWITCHES,
		seed: "Credentials",
	});
});

function askTool() {
	return defineTool({
		name: ASK_TOOL,
		description:
			"Asks the people of this session for a password, token or other secret: a private form shows in this " +
			"conversation and their Inbox. You never get the values: they are kept encrypted, for this session only, and " +
			`${RUN_TOOL} gives them to a command as environment variables. Answers \`{ request, status }\` at once; ` +
			"`request` is the credential's id. End your turn then: a notice comes when a person saved it (`resolved`) or " +
			"declined; after a decline go on without it, and don't ask in chat.",
		parameters: obj({
			fields: described(
				arr(
					obj({
						name: described(VariableName, "The environment variable commands get it in, such as STRIPE_API_KEY."),
						label: described(str({ min: 1, max: 100 }), "What the person reads above the box."),
						plain: opt(described(bool(), "Not secret (a user name): shown as typed and in outputs.")),
						multiline: opt(described(bool(), "Has several lines: a private key, a JSON key.")),
					}),
					{ min: 1, max: FIELDS_MAX },
				),
				"What to ask for, one form for all of it (a user name and its password).",
			),
			why: described(str({ min: 1, max: 4000 }), "What you will use it for, so the person can judge it."),
			minutes: opt(
				described(
					int({ min: 1, max: KEEP_MINUTES_MAX }),
					`How long it is kept before it is deleted (${KEEP_MINUTES} when left out).`,
				),
			),
		}),
		structuredOutputSchema: SessionRequestReceipt,
		execute: async ({ fields, why, minutes = KEEP_MINUTES }, _api, context) => {
			if (new Set(fields.map(({ name }) => name)).size !== fields.length)
				throw invalid("args", "credentials: each field needs a `name` of its own");
			return answered(await raiseAsAgents(CredentialRequest, { input: { fields, minutes }, why }, context));
		},
	});
}

/** The most output a command answers with, as bash's. */
const OUTPUT_LINES = 2000;
const OUTPUT_BYTES = 50 * 1024;

function runTool(masking: Masking) {
	return defineTool({
		name: RUN_TOOL,
		description:
			"Runs a bash command where bash runs, with the values of `credentials` in the environment variables named when " +
			'they were asked for. Use them by name in the command (curl -H "Authorization: Bearer $STRIPE_API_KEY"), or ' +
			'on a program\'s input (printf %s "$SUDO_PASSWORD" | sudo -S …). Values are masked in the output. Answers the ' +
			`last ${OUTPUT_LINES} lines or ${OUTPUT_BYTES / 1024}KB of it. Use bash for commands that need no credential.`,
		parameters: obj({
			credentials: described(arr(CredentialId, { min: 1, max: 8 }), `The credentials' ids: ${CREDENTIAL_FROM}.`),
			command: described(str({ min: 1, max: 100_000 }), "The bash command."),
			timeout: opt(described(num({ min: 1, max: 86_400 }), "Seconds until it is stopped; none when left out.")),
		}),
		structuredOutputSchema: obj({ output: str(), truncated: bool(), exitCode: int() }),
		outputLimits: { maxLines: OUTPUT_LINES, maxBytes: OUTPUT_BYTES, retain: "tail" },
		execute: async ({ credentials, command, timeout }, api, context) => {
			const { env } = api;
			if (env === undefined) throw invalid("args", "credentials: this conversation has no machine to run on");
			const kept = await masking.reveal(context);
			const values = [...new Set(credentials)].flatMap((id) => {
				const found = kept.find(({ credential }) => credential === id);
				if (found === undefined)
					throw invalid(
						"args",
						`credentials: ${id} isn't kept here: not saved yet, declined, expired or forgotten (ask again if needed)`,
					);
				return found.values;
			});
			const variables = Object.fromEntries(values.map(({ name, value }) => [name, value]));
			if (Object.keys(variables).length !== values.length)
				throw invalid("args", "credentials: two of these credentials use the same variable: run them apart");
			// Of everything kept, plain values left out; made here for the whole run, whatever is forgotten meanwhile.
			const redactor = masking.redactor();
			const streams = { stdout: redactor?.stream(), stderr: redactor?.stream() };
			const result = await env.exec(
				command,
				{
					cwd: env.cwd,
					env: variables,
					inheritEnv: true,
					...(timeout === undefined ? {} : { timeout }),
					// No `spill` and no `window`: the first would write raw output to a file, the second skip the masking.
					onOutput: (text, _context, { stream }) => {
						const masked = streams[stream]?.push(text) ?? text;
						if (masked !== "") api.output(masked);
					},
				},
				context,
			);
			for (const stream of [streams.stdout, streams.stderr]) {
				const rest = stream?.end() ?? "";
				if (rest !== "") api.output(rest);
			}
			if (!result.ok) {
				if (result.error.code === "timeout") throw new Error(`Command timed out after ${timeout} seconds`);
				throw result.error;
			}
			const { exitCode } = result.value;
			const { text, truncated } = api.retainedOutput();
			const reply = answered({ output: text, truncated, exitCode });
			if (exitCode === 0) return reply;
			const message = `Command exited with code ${exitCode}`;
			return { ...reply, isError: true, diagnostics: [{ severity: "error", code: "exit_code", message }] };
		},
	});
}

function listTool() {
	return defineTool({
		name: LIST_TOOL,
		description:
			"Lists the credentials kept for this session: ids, variables and how long each is kept, never values.",
		parameters: obj({}),
		structuredOutputSchema: arr(obj({ credential: CredentialId, variables: arr(str()), minutesLeft: int() })),
		replay: "safe",
		execute: async (_args, _api, context) => {
			const kept = await chord(async (ctx) => (await ctx.get(SessionCredentials, {})).list({}, ctx), context);
			return answered(
				kept.map(({ credential, fields, expiresAt }) => ({
					credential,
					variables: fields.map(({ name }) => name),
					minutesLeft: Math.max(0, Math.ceil((expiresAt - Date.now()) / 60_000)),
				})),
			);
		},
	});
}

function forgetTool(masking: Masking) {
	return defineTool({
		name: FORGET_TOOL,
		description:
			`Deletes a credential now (\`credential\`: ${CREDENTIAL_FROM}). Do it as soon as you are done with it, or when ` +
			"a person asks. Safe to repeat.",
		parameters: obj({ credential: CredentialId }),
		structuredOutputSchema: obj({}),
		execute: async ({ credential }, _api, context) => {
			await chord(async (ctx) => (await ctx.get(SessionCredentials, {})).forget({ credential }, ctx), context);
			masking.forget(credential);
			return answered({});
		},
	});
}
