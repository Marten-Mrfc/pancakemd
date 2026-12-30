import { type ComponentProps, type RenderContext, type Translate, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { fileIcon } from "./file-icons";
import { parseHtml, plainText } from "./html";
import { labelText } from "./label";
import { type ListItem, parseList } from "./list";

const Icon = component("Icon");

const FIRST_WORD = /^\s*(\S+)\s*/;
const SEPARATOR = /^\s*(?:(?:—|–|-|#|\/\/)\s+)?/;

interface Entry {
	name: string;
	/** The name with its link, when it has one. */
	html: string;
	linked: boolean;
	marked: boolean;
	comment: string;
}

export default function FileTree(props: ComponentProps, context: RenderContext) {
	const list = parseList(props.children?.value ?? "");
	if (!list) {
		context.warn("a :::files block has no list inside", 'Write one "- name" per file, indented under its folder');
		return <div>{props.children}</div>;
	}
	const depth = props.depth === undefined ? Number.POSITIVE_INFINITY : Number(props.depth);
	return (
		<div class="pc-files" role="group" style={`--copied: " ${context.t("copy.done")}"`} aria-label={labelText(props, context.t("files"))}>
			<Level items={list.items} path="" open={depth} t={context.t} />
		</div>
	);
}

function Level(props: { items: ListItem[]; path: string; open: number; t: Translate }) {
	return (
		<ul>
			{props.items.map((item) => (
				<li>
					<Row item={item} path={props.path} open={props.open} t={props.t} />
				</li>
			))}
		</ul>
	);
}

function Row({ item, path, open, t }: { item: ListItem; path: string; open: number; t: Translate }) {
	const entry = readEntry(item.html);
	const folder = item.items.length > 0 || entry.name.endsWith("/");
	if (/^(?:…|\.{3})$/.test(entry.name)) {
		return (
			<span class="pc-file pc-file-more">
				<span aria-hidden="true">…</span>
				<span class="pc-sr">{t("files.more")}</span>
				<Comment html={entry.comment} />
			</span>
		);
	}
	const name = entry.name.replace(/\/$/, "");
	const full = `${path}${name}`;
	const label = <span class="pc-file-name">{entry.linked ? raw(entry.html) : name}</span>;
	const mark = entry.marked ? "" : undefined;
	if (folder && item.items.length > 0) {
		return (
			<details open={open > 0}>
				<summary class="pc-file" data-marked={mark}>
					<Icon name="chevron-right" class="pc-chevron" />
					<Icon name="folder" class="pc-file-closed" />
					<Icon name="folder-open" class="pc-file-open" />
					{label}
					<Comment html={entry.comment} />
				</summary>
				<Level items={item.items} path={`${full}/`} open={open - 1} t={t} />
			</details>
		);
	}
	const icon = <Icon name={folder ? "folder" : fileIcon(name)} />;
	if (entry.linked) {
		return (
			<span class="pc-file" data-marked={mark}>
				{icon}
				{label}
				<Comment html={entry.comment} />
			</span>
		);
	}
	return (
		<span class="pc-file" data-marked={mark}>
			<button type="button" class="pc-file-copy" data-copy={full} title={t("files.copy", { path: full })}>
				{icon}
				{label}
			</button>
			<Comment html={entry.comment} />
		</span>
	);
}

function Comment(props: { html: string }) {
	return props.html ? <span class="pc-file-comment">{raw(props.html)}</span> : null;
}

/** "name comment", where the name may be bold, a link, or in backticks when it contains spaces. */
function readEntry(html: string): Entry {
	const head = parseHtml(html)[0];
	if (head && /^(?:strong|a|code)$/.test(head.tag)) {
		const comment = html.slice(head.start + head.outer.length).replace(SEPARATOR, "");
		const linked = head.outer.includes("<a ");
		return { name: plainText(head.inner), html: linked ? head.outer : "", linked, marked: head.tag === "strong", comment };
	}
	const word = FIRST_WORD.exec(html);
	const comment = html.slice(word?.[0].length ?? 0).replace(SEPARATOR, "");
	return { name: plainText(word?.[1] ?? html), html: "", linked: false, marked: false, comment };
}
