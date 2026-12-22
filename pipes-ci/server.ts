// The CI on the server: `PipesCi`, for owners only, which polls GitHub from its first holder to its last.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { runsReader } from "./github.ts";
import { PipesCi } from "./own.ts";
import { NOT_LOADED, pollRuns } from "./poll.ts";

export default defineFacet((host) => {
	host.serve(
		PipesCi,
		(_params, _principal, _admitted, self) => {
			const state = self.writable(NOT_LOADED);
			self.open(
				async () => pollRuns(runsReader(), (next) => state.set(next)),
				(stop) => stop(),
			);
			return { ci: self.derive([state], ([now]) => now) };
		},
		{ admit: admitOwner },
	);
});
