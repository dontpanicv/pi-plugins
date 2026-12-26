// Where the sidebar shows a Space's threads: right under it, as branches of it. Pure.

import type { Group } from "./groups.ts";

/** A person's Spaces, each with its threads by their sessions and how each stands. */
export type SpaceGraph = readonly {
	readonly session: string;
	readonly threads: readonly { readonly thread: string; readonly group: Group }[];
}[];

/** How one row of a list is drawn: a Space (with branches below it or none), a branch, or a thread whose Space isn't here. */
export type RowMark =
	| { readonly kind: "space"; readonly branches: boolean }
	| { readonly kind: "thread"; readonly group: Group; readonly last: boolean }
	| { readonly kind: "apart"; readonly group: Group };

/**
 * The rows `ids` of one list in the order they show, with their marks. A Space and its threads stand together where the
 * first of them stood (the last touched one, as Pi sorts sessions), the Space first and its threads in the order they
 * had; every other row keeps its place among them.
 */
export function arranged(
	ids: readonly string[],
	graph: SpaceGraph,
): readonly { readonly id: string; readonly mark?: RowMark }[] {
	const here = new Set(ids);
	const groupOf = new Map<string, Group>();
	const spaceOf = new Map<string, string>();
	const spaces = new Set<string>();
	for (const { session, threads } of graph) {
		spaces.add(session);
		for (const { thread, group } of threads) {
			groupOf.set(thread, group);
			spaceOf.set(thread, session);
		}
	}
	const shown = new Set<string>();
	const rows: { id: string; mark?: RowMark }[] = [];
	for (const id of ids) {
		if (shown.has(id)) continue;
		const space = spaces.has(id) ? id : spaceOf.get(id);
		if (space === undefined) {
			rows.push({ id });
			continue;
		}
		if (!here.has(space)) {
			rows.push({ id, mark: { kind: "apart", group: groupOf.get(id)! } });
			continue;
		}
		const branches = ids.filter((one) => spaceOf.get(one) === space);
		rows.push({ id: space, mark: { kind: "space", branches: branches.length > 0 } });
		for (const [at, one] of branches.entries())
			rows.push({ id: one, mark: { kind: "thread", group: groupOf.get(one)!, last: at === branches.length - 1 } });
		for (const one of [space, ...branches]) shown.add(one);
	}
	return rows;
}
