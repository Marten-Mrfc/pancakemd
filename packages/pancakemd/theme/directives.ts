const asides = [
	"info",
	"note",
	"tip",
	"success",
	"warning",
	"caution",
	"danger",
	"example",
	"experimental",
	"important",
	"deprecated",
	"bug",
	"performance",
];

export default {
	...Object.fromEntries(asides.map((name) => [name, "Aside"])),
	details: "Details",
	files: "FileTree",
	kbd: "Kbd",
	cmd: "Cmd",
} satisfies Record<string, string>;
