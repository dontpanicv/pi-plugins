// Values out of text: as they are, encoded, and split between chunks.
import assert from "node:assert/strict";
import { it } from "node:test";
import { REDACTED, redactorOf } from "../redact.ts";

const SECRET = "s3cr3t/+pass word&1";
const redactor = redactorOf([SECRET, "hunter2", "line-one-of-key\nline-two-of-key"])!;

it("takes a value out in its common forms", () => {
	const hex = Buffer.from(SECRET).toString("hex");
	for (const form of [SECRET, encodeURIComponent(SECRET), hex, hex.toUpperCase(), "hunter2", "line-two-of-key"])
		assert.equal(redactor.text(`a ${form} b`), `a ${REDACTED} b`);
});

it("takes a value out of longer base64 texts, wherever it starts", () => {
	for (const user of ["", "a", "ab", "abc", "someone:"]) {
		const text = Buffer.from(`${user}${SECRET}:x`).toString("base64");
		const left = redactor.text(text);
		assert.ok(left.includes(REDACTED), text);
		assert.ok(!Buffer.from(left.replace(REDACTED, ""), "base64").toString().includes("s3cr3t"));
	}
});

it("finds a value split between chunks, at every place, and changes nothing else", () => {
	const text = `start ${SECRET} mid hunter2 ${SECRET}hunter2 end hunter`;
	const expected = redactor.text(text);
	for (let size = 1; size <= text.length; size++) {
		const stream = redactor.stream();
		let out = "";
		for (let at = 0; at < text.length; at += size) out += stream.push(text.slice(at, at + size));
		assert.equal(out + stream.end(), expected, `chunks of ${size}`);
	}
});

it("doesn't leave the rest of a value that starts with another", () => {
	const both = redactorOf(["abcd", "abcdefgh"])!;
	const stream = both.stream();
	assert.equal(stream.push("x abcde") + stream.push("fgh y") + stream.end(), `x ${REDACTED} y`);
});

it("walks JSON, pictures left as they are", () => {
	const picture = { type: "image", data: "hunter2" };
	assert.deepEqual(redactor.json({ a: ["hunter2", 1, null], hunter2: true, picture }), {
		a: [REDACTED, 1, null],
		[REDACTED]: true,
		picture,
	});
	assert.equal(redactorOf([]), undefined);
});
