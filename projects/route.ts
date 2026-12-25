// The project page's piece of the address: the thread open in the Overview, none its list.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export const projectRoute: RouteShape<SessionId | undefined> = {
	parse: (segments) => {
		const [part, thread, ...more] = segments;
		if (part === undefined) return { value: undefined, inner: [] };
		// Cast: an id typed into the address; a session that isn't there shows as not available.
		if (part !== "thread" || thread === undefined || more.length > 0) return undefined;
		return { value: thread as SessionId, inner: [] };
	},
	format: (thread) => (thread === undefined ? [] : ["thread", thread]),
};
