// The request's form: masked boxes, Save sending the values to the server alone, and nothing for a reader who can't
// answer.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type RequestId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { CredentialRequestForm } from "../credential-form.tsx";
import { CredentialForm, type TypedValue } from "../own.ts";

const pi = ids.workspace("pi");

let page: PageStandIns;
let saved: { request: string; values: readonly TypedValue[] }[];
let declined: number;

beforeEach(async () => {
	saved = [];
	declined = 0;
	page = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root", things: [] },
			serve: [
				{
					serve: (host) =>
						host.serve(
							CredentialForm,
							() => ({
								save: async (args) => {
									saved.push(args);
									return null;
								},
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things"],
			address: `/w/${pi}`,
		},
		context,
	);
});
afterEach(() => page.close(context));

/** The form as Things draws it for someone who may answer, or `given`. */
function draw(given: Partial<ComponentProps<typeof CredentialRequestForm>> = {}) {
	const props = {
		request: "r1" as RequestId,
		workspace: pi,
		input: {
			fields: [
				{ name: "API_USER", label: "User", plain: true },
				{ name: "API_TOKEN", label: "API token" },
			],
			minutes: 60,
		},
		canAnswer: true,
		pending: false,
		failed: false,
		refreshing: false,
		decline: async () => {
			declined += 1;
		},
		...given,
	} as ComponentProps<typeof CredentialRequestForm>;
	page.render(<CredentialRequestForm {...props} />);
}

it("masks a secret, shows it on request, and saves the values to the server", async () => {
	draw();
	const token = (await page.screen.findByLabelText("API token")) as HTMLInputElement;
	assert.equal(token.type, "password");
	assert.equal((page.screen.getByLabelText("User") as HTMLInputElement).type, "text");
	const save = page.screen.getByRole("button", { name: "Save" });
	await page.user.type(page.screen.getByLabelText("User"), "ann");
	assert.ok(save.matches(":disabled, [aria-disabled=true]"), "not before every box is filled");
	await page.user.type(token, "s3cret");
	await page.user.click(page.screen.getByRole("button", { name: "Show" }));
	assert.equal(token.type, "text");
	await page.user.click(save);
	await waitFor(() => assert.equal(saved.length, 1));
	const values = [
		{ name: "API_USER", value: "ann" },
		{ name: "API_TOKEN", value: "s3cret" },
	];
	assert.deepEqual(saved, [{ request: "r1", values }]);
	await waitFor(() => assert.equal(token.value, "", "not kept in the page"));
	assert.deepEqual(page.errors, []);
});

it("declines, and says how long a credential is kept", async () => {
	draw();
	await page.screen.findByText(/deleted after 1 hour/);
	await page.user.click(page.screen.getByRole("button", { name: "Decline" }));
	assert.equal(declined, 1);
	assert.deepEqual(saved, []);
});

it("draws nothing for someone who can't answer", () => {
	draw({ canAnswer: false });
	assert.ok(page.screen.queryByRole("button", { name: "Save" }) === null);
});
