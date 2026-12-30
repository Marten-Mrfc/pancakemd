const BY_NAME: Record<string, string> = {
	"package.json": "package",
	"cargo.toml": "package",
	"build.gradle": "package",
	"build.gradle.kts": "package",
	"pom.xml": "package",
	"readme.md": "book-open",
	dockerfile: "container",
	license: "scale",
};

const BY_EXTENSION: Record<string, string> = {
	md: "file-text",
	mdx: "file-text",
	txt: "file-text",
	pdf: "file-text",
	log: "scroll-text",
	json: "braces",
	yml: "sliders-horizontal",
	yaml: "sliders-horizontal",
	toml: "sliders-horizontal",
	ini: "sliders-horizontal",
	conf: "sliders-horizontal",
	properties: "sliders-horizontal",
	env: "key-round",
	pem: "key-round",
	key: "key-round",
	lock: "lock",
	css: "palette",
	scss: "palette",
	html: "code-xml",
	xml: "code-xml",
	svg: "image",
	png: "image",
	jpg: "image",
	jpeg: "image",
	gif: "image",
	webp: "image",
	ico: "image",
	mp4: "film",
	webm: "film",
	mp3: "music",
	ogg: "music",
	wav: "music",
	ttf: "type",
	woff: "type",
	woff2: "type",
	sql: "database",
	db: "database",
	sqlite: "database",
	sh: "square-terminal",
	bash: "square-terminal",
	bat: "square-terminal",
	ps1: "square-terminal",
	zip: "file-archive",
	gz: "file-archive",
	tar: "file-archive",
	jar: "file-archive",
};

const CODE = /^(?:[cm]?[jt]sx?|rs|go|py|rb|java|kts?|c|h|cpp|cs|php|swift|lua|vue|svelte|dart|scala|zig|ex|exs)$/;

export function fileIcon(name: string): string {
	const lower = name.toLowerCase();
	const extension = lower.slice(lower.lastIndexOf(".") + 1);
	return BY_NAME[lower] ?? BY_EXTENSION[extension] ?? (CODE.test(extension) && extension !== lower ? "file-code" : "file");
}
