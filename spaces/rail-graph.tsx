// A Space and its threads as a graph in the sidebar: the threads stand under their Space, joined to it as branches to a
// trunk, each with a node in the colour of what it needs (`rail-graph.css`).
//
// Pi has no way to group a project's sessions, so this only marks and orders Pi's own rows, found by their marks on the
// page (`data-coding-item`): their menus, renaming, dragging and status stay Pi's. Should an update change those marks,
// the sidebar is Pi's plain list again.

import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { Spaces } from "./contract.ts";
import { arranged, type RowMark, type SpaceGraph } from "./rail-order.ts";

const NO_PARAMS = {};
const READ = ["graph"] as const;

/** Keeps the sidebar's rows in order and marked: a component of the page's life that draws nothing. */
export function RailGraph() {
	const hold = useHeld(Spaces, NO_PARAMS, READ);
	const graph = hold.kind === "ready" ? hold.held.data.graph : undefined;
	useEffect(() => {
		if (graph === undefined || graph.length === 0) return;
		drawAll(graph);
		// Rows come and go as places open, sessions are touched and the phone's drawer opens: before the page paints them.
		const watcher = new MutationObserver((changes) => {
			if (changes.some(concernsRows)) drawAll(graph);
		});
		watcher.observe(document.body, { childList: true, subtree: true });
		return () => {
			watcher.disconnect();
			for (const list of lists()) clear(list);
		};
	}, [graph]);
	return null;
}

const ROW = "[data-coding-item-of]";

/** Whether a change of the page touched a list of rows: most don't (an answer being written). */
function concernsRows({ target, addedNodes }: MutationRecord): boolean {
	if (target instanceof Element && target.querySelector(`:scope > ${ROW}`) !== null) return true;
	return [...addedNodes].some(
		(node) => node instanceof Element && (node.matches(ROW) || node.querySelector(ROW) !== null),
	);
}

/** Every list with a session among its rows. */
function lists(): Set<HTMLElement> {
	const found = new Set<HTMLElement>();
	for (const row of document.querySelectorAll('[data-coding-item-of="session"]'))
		if (row.parentElement !== null) found.add(row.parentElement);
	return found;
}

const rowsOf = (list: HTMLElement) => [...list.children].filter((row) => row instanceof HTMLElement);

function drawAll(graph: SpaceGraph): void {
	for (const list of lists()) draw(list, graph);
}

function draw(list: HTMLElement, graph: SpaceGraph): void {
	// A row without an id keeps its place: Pi's own notes among the rows.
	const byId = new Map(rowsOf(list).map((row, at) => [row.dataset.codingItem ?? `at ${at}`, row]));
	const order = arranged([...byId.keys()], graph);
	if (order.every(({ mark }) => mark === undefined)) {
		clear(list);
		return;
	}
	list.toggleAttribute("data-space-graph", true);
	for (const [at, { id, mark }] of order.entries()) {
		const row = byId.get(id)!;
		const place = String(at);
		if (row.style.order !== place) row.style.order = place;
		markRow(row, mark);
	}
}

function markRow(row: HTMLElement, mark: RowMark | undefined): void {
	set(row, "data-space-row", mark?.kind);
	set(row, "data-space-state", mark === undefined || mark.kind === "space" ? undefined : mark.group);
	const goesOn = mark?.kind === "space" ? mark.branches : mark?.kind === "thread" && !mark.last;
	set(row, "data-space-goes-on", goesOn ? "" : undefined);
}

function set(row: HTMLElement, name: string, value: string | undefined): void {
	if (value === undefined) row.removeAttribute(name);
	else if (row.getAttribute(name) !== value) row.setAttribute(name, value);
}

function clear(list: HTMLElement): void {
	if (!list.hasAttribute("data-space-graph")) return;
	list.removeAttribute("data-space-graph");
	for (const row of rowsOf(list)) {
		row.style.order = "";
		markRow(row, undefined);
	}
}
