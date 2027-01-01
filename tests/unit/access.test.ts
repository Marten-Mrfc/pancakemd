import { expect, test } from "bun:test";
import { mayOpenFiles } from "../../packages/pancakemd/src/dev/access";

const asked = (host: string, origin?: string) => new Request("http://localhost:4321/", { headers: { host, ...(origin && { origin }) } });

test("only a page of this server on this computer changes files", () => {
	const own = asked("localhost:4321", "http://localhost:4321");
	expect(["127.0.0.1", "::1", "::ffff:127.0.0.1"].map((address) => mayOpenFiles(own, address))).toEqual([true, true, true]);
	expect(mayOpenFiles(asked("localhost:4321", "https://example.com"), "127.0.0.1")).toBe(false);
	expect(mayOpenFiles(asked("localhost:4321"), "127.0.0.1")).toBe(false);
});

test("another computer cannot by saying that it is this one", () => {
	const own = asked("localhost:4321", "http://localhost:4321");
	expect(["192.168.1.20", "::ffff:192.168.1.20", "fe80::1", undefined].map((address) => mayOpenFiles(own, address))).toEqual([false, false, false, false]);
});
