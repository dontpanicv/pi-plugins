// The limits on the server: `Limits`, for owners only, which reads the subscriptions from its first holder to its last.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { admitOwner, ServerRuntime, thingAs } from "@earendil-works/pi-roam/v1/server";
import { claudeReader } from "./claude.ts";
import { Limits, type Subscription } from "./own.ts";
import { type Memory, pollLimits } from "./poll.ts";

export default defineFacet((host) => {
	const memory: Memory = { askAt: 0 };
	host.serve(
		Limits,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const read = claudeReader(() => runtime.value.host, thingAs(self, ModelProvider));
			const known = self.writable<Subscription[] | null>(null);
			self.open(
				async () => pollLimits(read, memory, (next) => known.set(next)),
				(stop) => stop(),
			);
			return {
				loaded: self.derive([known], ([now]) => now !== null),
				subscriptions: self.derive([known], ([now]) => now ?? []),
			};
		},
		{ admit: admitOwner },
	);
});
