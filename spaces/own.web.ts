// The names only the plugin's page uses.

import { bool, type SessionId } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";

const spacesWeb = plugin("vojtech.spaces");

/** The Overview, a view of a Space's session; its value the thread open in it. */
export const OverviewPane = spacesWeb.sidePart<SessionId | undefined>("overview");

/** Whether the Overview opened by itself in a session (the part) on this device: once, so a closed one stays closed. */
export const OpenedByItself = spacesWeb.pageSlot("opened", { initial: false, stored: { version: 1, schema: bool() } });
