import { expect, test } from "bun:test";
import repository from "../../package.json";
import manifest from "../../packages/pancakemd/package.json";

test("the package brings the one version of Bun that its compiled code is made with", () => {
	const versions = Object.entries(manifest.optionalDependencies).filter(([name]) => name.startsWith("@oven/"));
	expect(versions.length).toBeGreaterThan(5);
	expect([...new Set(versions.map(([, version]) => `bun@${version}`))]).toEqual([repository.packageManager]);
});
