// A session's Space on the page: the space thing living in it, held with all the page shows of it.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { type Held, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { type SpaceId, SpaceKind } from "./contract.ts";

/** What the page reads of a Space. */
export const SPACE_READ = [
	"goal",
	"instructions",
	"threadModel",
	"paused",
	"linked",
	"watchesPrs",
	"threads",
	"suggestions",
	"schedules",
	"filesFolder",
] as const;

export type SpaceHeld = Held<typeof SpaceKind.contract, typeof SPACE_READ>;

export type SpaceState =
	| { readonly kind: "loading" }
	/** The session is no Space, or not one the reader sees. */
	| { readonly kind: "none" }
	| { readonly kind: "failed"; readonly error: string }
	| { readonly kind: "ready"; readonly held: SpaceHeld };

export function useSpace(session: SessionId): SpaceState {
	const things = useThings(session, { kind: SpaceKind });
	const own = things.kind === "ready" ? things.rows.find((row) => row.from === null) : undefined;
	// Cast: the list was asked for this kind alone.
	const hold = useThing(SpaceKind, session, own?.thing as SpaceId | undefined, SPACE_READ);
	if (things.kind === "failed") return { kind: "failed", error: things.error };
	if (things.kind === "unavailable" || (things.kind === "ready" && own === undefined)) return NONE;
	if (hold.kind === "failed") return { kind: "failed", error: hold.error };
	if (hold.kind === "unavailable") return NONE;
	return hold.kind === "ready" ? { kind: "ready", held: hold.held } : LOADING;
}

const NONE = { kind: "none" } as const;
const LOADING = { kind: "loading" } as const;
