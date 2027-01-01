import { expect, test } from "bun:test";
import { eventually, page, testSite } from "../support/site";

const variables = 'version:\n  from: package.json#version\nport:\n  from: src/server.ts\n  match: "PORT = (\\\\d+)"\n';

test("variables come from files of the project, and dev follows those", async () => {
	const project = testSite({
		"content/index.md": page("Version :var[version] on port :var[port]."),
		"variables.yml": variables,
		"package.json": '{ "version": "2.4.0", "dependencies": { "pancakemd": "*" } }',
		"src/server.ts": "export const PORT = 8080;\n",
	});
	await project.build();
	expect(project.out("index.html")).toContain("Version 2.4.0 on port 8080.");
	const { url } = await project.dev();
	await eventually(url, "on port 8080");
	project.write("src/server.ts", "export const PORT = 9000;\n");
	await eventually(url, "on port 9000");
});

test("an older version has the values of its own time", async () => {
	const project = testSite({
		"content/index.md": page("Version :var[version]."),
		"variables.yml": "version: { from: package.json#version }\n",
		"package.json": '{ "version": "1.0.0", "dependencies": { "pancakemd": "*" } }',
		".gitignore": "node_modules\ndist\n",
	});
	const git = (...args: string[]) => Bun.spawnSync(["git", "-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: project.root });
	git("init", "-q");
	git("add", ".");
	git("commit", "-qm", "one");
	git("tag", "v1");
	project.write("package.json", '{ "version": "2.0.0", "dependencies": { "pancakemd": "*" } }');
	project.write("pancakemd.config.json", '{ "versions": [{ "label": "2" }, { "label": "1", "ref": "v1" }] }');
	await project.build();
	expect(project.out("index.html")).toContain("Version 2.0.0.");
	expect(project.out("1/index.html")).toContain("Version 1.0.0.");
});

test("a value that is gone stops the build and says where", async () => {
	const project = testSite({ "content/index.md": page(":var[version]"), "variables.yml": "version: { from: lost.json#a }\n" });
	expect(project.build()).rejects.toThrow("variable version: there is no file lost.json");
});
