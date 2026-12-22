// The names only the plugin's page uses: the CI pane, and the sessions it already opened in.

import { bool } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";

const pipesCiWeb = plugin("vojtech.pipesci");

/** The CI pane, a view of a session's area. */
export const CiPaneToken = pipesCiWeb.sidePart<undefined>("pane");

/** Whether the pane opened by itself in a session (the part) on this device: once, so a closed pane stays closed. */
export const OpenedByItself = pipesCiWeb.pageSlot("opened", { initial: false, stored: { version: 1, schema: bool() } });
