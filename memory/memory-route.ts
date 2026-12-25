// The memory view's piece of the address: no segment for the files (on a wide page with the index open beside them), or
// one file's path below `/memories`, so opening a file is a history step.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";
import { checkedPath, ROOT } from "./paths.ts";

/** The file the view shows by its whole path; `undefined`: none chosen. */
export const MemoryRoute: RouteShape<string | undefined> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: undefined, inner: [] };
		const checked = checkedPath(`${ROOT}/${segments.join("/")}`);
		return checked.kind === "path" ? { value: checked.path, inner: [] } : undefined;
	},
	format: (path) => (path === undefined ? [] : path.slice(ROOT.length + 1).split("/")),
};
