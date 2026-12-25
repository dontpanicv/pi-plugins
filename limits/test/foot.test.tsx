// The foot: Pi Roam's own controls stay, the limits' row over them shows for an owner with a subscription, and says
// itself in words when pressed.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { Sidebar } from "@earendil-works/elanor-react";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { RailFootModel } from "@earendil-works/pi-roam/v1/web/coding";
import { Foot } from "../foot.tsx";
import { Limits, type Subscription } from "../own.ts";

const HOUR = 3_600_000;
const pi = ids.workspace("pi");

let page: PageStandIns;
afterEach(() => page.close(context));

async function draw(subscriptions: Subscription[]): Promise<string[]> {
	const pressed: string[] = [];
	page = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root", things: [] },
			serve: [
				{
					serve: (host) =>
						host.serve(Limits, () => ({ loaded: constant(true), subscriptions: constant(subscriptions) }), {
							admit: () => constant(allow({})),
						}),
				},
			],
			builtIns: ["things"],
			as: { person: ids.person("ann"), name: "Ann", owner: true },
			address: `/w/${pi}`,
		},
		context,
	);
	const model: RailFootModel = {
		frame: { kind: "sidebar", collapsed: false },
		settings: { pressed: false, toggle: () => pressed.push("settings") },
		inbox: { pressed: false, toggle: () => pressed.push("inbox"), label: "Inbox, 2", tip: "Inbox", waiting: true },
		things: { shown: "none", show: (next) => pressed.push(next) },
	};
	page.render(
		<Sidebar.Root>
			<Foot model={model} />
		</Sidebar.Root>,
	);
	return pressed;
}

it("keeps the foot's own controls, with no row where there is no subscription", async () => {
	const pressed = await draw([]);
	await page.user.click(await page.screen.findByRole("button", { name: "Inbox, 2" }));
	await page.user.click(page.screen.getByRole("button", { name: "Settings" }));
	const things = document.querySelector("[data-coding-things-switch]");
	assert.ok(things !== null);
	await page.user.click(things);
	assert.deepEqual(pressed, ["inbox", "settings", "content"]);
	assert.ok(document.querySelector("[data-coding-pi-mark]") !== null);
	assert.ok(document.querySelector("[data-coding-rail-collapse]") !== null);
	assert.equal(document.querySelector("[data-limits]"), null);
});

it("draws a bar per limit and says them in words when pressed", async () => {
	const limit = (id: string, left: number, hoursLeft: number, hours: number) => ({
		id,
		left,
		resetsAt: (Date.now() + hoursLeft * HOUR) as EpochMs,
		lengthMs: hours * HOUR,
		model: "",
	});
	const limits = [limit("session", 20, 2.5, 5), limit("week", 90, 84, 168)];
	await draw([{ id: "a", name: "Claude", limits, readAt: 1 as EpochMs, error: "" }]);
	const row = await page.screen.findByRole("button", { name: "Limits: Claude 20% left" });
	assert.deepEqual(
		[...row.querySelectorAll("[data-standing]")].map((bar) => bar.getAttribute("data-standing")),
		["over", "spare"],
	);
	await page.user.click(row);
	for (const words of ["5 hours", "20% left", "30% over pace", "Week", "40% to spare"])
		await page.screen.findByText(words);
});
