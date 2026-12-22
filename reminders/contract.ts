// The reminder tools kind (`vojtech.reminders.tools`): whether the session's agents get the reminder tools, one switch
// each. The plugin seeds one in Pi, so every session has them unless a place switches them off. Data only.

import { agentTool } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { remindersPlugin } from "./plugin.ts";

/** The reminder tools' switches, in the order Settings shows them. */
export const REMINDER_SWITCHES = ["set", "list", "cancel"] as const;

/** The reminder tools: one switch per tool. */
export const ReminderToolsKind = remindersPlugin.thing("tools", toolSwitches(REMINDER_SWITCHES, "Reminders"));

/** The tools' names, as the agents' scripts call them (`vojtech__reminders__tools__set`). */
export const SET_TOOL = agentTool(ReminderToolsKind.name, "set");
export const LIST_TOOL = agentTool(ReminderToolsKind.name, "list");
export const CANCEL_TOOL = agentTool(ReminderToolsKind.name, "cancel");
