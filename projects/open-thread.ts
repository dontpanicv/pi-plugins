// How a thread named in the conversation opens: in the Overview while the project's page is around it, else on its own.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useLinks } from "@earendil-works/pi-roam/v1/web";
import { createContext, useContext } from "react";

export const OpenThreadHere = createContext<((thread: SessionId) => void) | undefined>(undefined);

export function useOpenThread(): (thread: SessionId) => void {
	const here = useContext(OpenThreadHere);
	const links = useLinks();
	return here ?? ((thread) => links.open({ kind: "workspace", workspace: thread }));
}
