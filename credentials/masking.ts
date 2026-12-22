// What a session's worker knows of the credentials its commands were given, to take their values out of every tool's
// result before it is stored or read by the model: a command may have written one to a file that `read` or `bash`
// shows later. In memory only, each until it is forgotten or its time is up.

import type { Context } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { type Revealed, SessionCredentials } from "./own.ts";
import { credentialsPlugin } from "./plugin.ts";
import { type Redactor, redactorOf } from "./redact.ts";

/** The session's credentials as last read, and the redactor of their values. */
export class Masking {
	#kept: readonly Revealed[] = [];
	#redactor: Redactor | undefined;
	/** The first read, so what an earlier worker of the session used is masked too; again after a failure. */
	#first: Promise<unknown> | undefined;

	/** Reads the session's credentials with their values, and masks them from now on. */
	async reveal(context: Context): Promise<readonly Revealed[]> {
		const kept = await chord(async (ctx) => (await ctx.get(SessionCredentials, {})).reveal({}, ctx), context);
		this.#set(kept);
		return kept;
	}

	/** Stops knowing `credential`. */
	forget(credential: string): void {
		this.#set(this.#kept.filter((kept) => kept.credential !== credential));
	}

	/** The redactor of what is kept now; `undefined` for nothing. */
	redactor(): Redactor | undefined {
		const now = Date.now();
		if (this.#kept.some(({ expiresAt }) => expiresAt <= now))
			this.#set(this.#kept.filter(({ expiresAt }) => expiresAt > now));
		return this.#redactor;
	}

	/** Masks every tool's result, and what `bash` shows while it runs (kept with the session before its result is). */
	readonly extension = defineExtension({
		name: credentialsPlugin.id("masking"),
		hooks: [
			hook(ToolTask, {
				afterTool: async (_call, result, _api, context) => (await this.#current(context))?.json(result),
			}),
		],
		wraps: [
			{
				kind: "tool",
				tool: "bash",
				wrap: (tool) => ({
					...tool,
					execute: async (args, api, context) => {
						const stream = (await this.#current(context))?.stream();
						if (stream === undefined) return tool.execute(args, api, context);
						const flush = () => {
							const rest = stream.end();
							if (rest !== "") api.output(rest);
						};
						try {
							return await tool.execute(
								args,
								{
									...api,
									output: (chunk) => {
										const masked = stream.push(
											typeof chunk === "string" ? chunk : Buffer.from(chunk).toString(),
										);
										if (masked !== "") api.output(masked);
									},
									// Without a window no output is skipped, so all of it is masked.
									outputWindow: undefined,
									retainedOutput: () => {
										flush();
										return api.retainedOutput();
									},
								},
								context,
							);
						} finally {
							flush();
						}
					},
				}),
			},
		],
	});

	/** The redactor, once the session's credentials were read a first time. */
	async #current(context: Context): Promise<Redactor | undefined> {
		this.#first ??= this.reveal(context).catch((error) => {
			this.#first = undefined;
			throw error;
		});
		await this.#first;
		return this.redactor();
	}

	#set(kept: readonly Revealed[]): void {
		this.#kept = kept;
		this.#redactor = redactorOf(
			kept.flatMap(({ fields, values }) => {
				const plain = new Set(fields.filter((field) => field.plain === true).map(({ name }) => name));
				return values.filter(({ name }) => !plain.has(name)).map(({ value }) => value);
			}),
		);
	}
}
