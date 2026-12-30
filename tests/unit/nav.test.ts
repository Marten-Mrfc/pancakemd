import { describe, expect, test } from "bun:test";
import type { NavItem } from "pancakemd";
import { RenderedSidebar } from "../../packages/pancakemd/src/nav";
import { SplitSidebar } from "../../packages/pancakemd/src/split-sidebar";

const items: NavItem[] = [
	{ type: "link", title: "Intro", href: "/docs/intro/" },
	{
		type: "group",
		label: "Guides",
		href: "/docs/guides/",
		items: [
			{ type: "group", label: "Deep", items: [{ type: "link", title: "Leaf", href: "/docs/guides/deep/leaf/" }] },
			{ type: "link", title: "Side", href: "/docs/guides/side/" },
		],
	},
];
const html =
	'<a href="/docs/intro/"><a href="/docs/guides/"><details data-pc-group="1"><details data-pc-group="1.0"><a href="/docs/guides/deep/leaf/">';
const sidebar = new RenderedSidebar(html, items);
const mark = (href: string) => sidebar.html(href);

describe("RenderedSidebar", () => {
	test("marks the link and opens every group around it", () => {
		expect(mark("/docs/guides/deep/leaf/")).toBe(
			'<a href="/docs/intro/"><a href="/docs/guides/"><details data-pc-group="1" open><details data-pc-group="1.0" open><a href="/docs/guides/deep/leaf/" aria-current="page">',
		);
	});

	test("opens a group on its own page, and nothing for a page outside the sidebar", () => {
		expect(mark("/docs/guides/")).toContain('data-pc-group="1" open><details data-pc-group="1.0">');
		expect(mark("/elsewhere/")).toBe(html);
	});

	test("gives the same page as bytes, also with letters outside ASCII", () => {
		const wide = new RenderedSidebar(`<b>Überblick – 日本</b>${html}`, items);
		for (const href of ["/docs/guides/deep/leaf/", "/docs/guides/", "/elsewhere/"]) {
			expect(Buffer.concat(wide.bytes(href)).toString()).toBe(wide.html(href));
		}
	});
});

describe("SplitSidebar", () => {
	const link = (href: string) => `<li><a href="${href}">Página ${href}</a></li>`;
	const group = (key: string, href: string, list: string, attribute = "") =>
		`<li><a class="t" href="${href}">G</a><details data-pc-group="${key}"${attribute}><summary>G</summary><ul>${list}</ul></details></li>`;
	const leaves = (prefix: string) => Array.from({ length: 298 }, (_, i): NavItem => ({ type: "link", title: "x", href: `${prefix}${i}/` }));
	const html = (prefix: string) => leaves(prefix).map((item) => link(item.href ?? "")).join("");
	const tree: NavItem[] = [
		{ type: "group", label: "A", href: "/a/", items: [...leaves("/a/"), { type: "group", label: "D", href: "/a/d/", items: leaves("/a/d/") }] },
		{ type: "group", label: "B", href: "/b/", items: leaves("/b/") },
	];
	const text = `<ul>${group("0", "/a/", html("/a/") + group("0.298", "/a/d/", html("/a/d/")))}${group("1", "/b/", html("/b/"))}</ul>`;
	const published: string[] = [];
	const more = (direction: string, href: string) => `<li class="more"><a href="${href}">${direction}</a></li>`;
	const publish = (whole: string) => `/rest-${published.push(whole)}.html`;
	const split = SplitSidebar.of(text, tree, publish, more);
	const count = (page: string) => page.match(/<li>/g)?.length;

	test("keeps the groups around the page, and one link of every other group", () => {
		expect(published).toEqual([text]);
		const page = split?.html("/a/d/7/") ?? "";
		expect(count(page)).toBe(1 + 298 + 1 + 298 + 1 + 1);
		expect(page).toContain('data-pc-group="0.298" open><summary>');
		expect(page).toContain('<a href="/a/d/7/" aria-current="page">Página');
		expect(page).toContain('data-pc-group="1" data-pc-part><summary>G</summary><ul><li><a href="/b/0/">Página /b/0/</a></li></ul></details>');
		expect(page).toEndWith(`<template data-pc-rest="/rest-1.html">${more("before", "")}${more("after", "")}</template>`);
	});

	test("marks one link, also on the page of a group and on its first page", () => {
		for (const href of ["/a/", "/a/d/", "/a/0/", "/a/d/0/", "/b/", "/b/0/", "/b/297/"]) {
			const page = split?.html(href) ?? "";
			expect(page.split("aria-current")).toHaveLength(2);
			expect(page).toContain(`href="${href}" aria-current="page"`);
		}
		expect(split?.html("/elsewhere/")).not.toContain(" open");
	});

	test("leaves small sidebars alone, and groups that start open whole", () => {
		expect(SplitSidebar.of(html("/a/").slice(0, 900), tree, publish, more)).toBeUndefined();
		const open = `<ul>${group("0", "/a/", html("/a/"), " open")}${group("1", "/b/", html("/b/"))}</ul>`;
		expect(count(SplitSidebar.of(open.padEnd(40_000), tree, publish, more)?.html("/a/3/") ?? "")).toBe(1 + 298 + 1 + 1);
	});

	test("shows only the links around the page from a long list, with links to the rest", () => {
		const many = Array.from({ length: 1020 }, (_, i): NavItem => ({ type: "link", title: "x", href: `/m/${i}/` }));
		const list = many.map((item) => link(item.href ?? "")).join("");
		const flat = SplitSidebar.of(`<ul>${link("/m/")}<li><i>Título</i></li></ul><ul>${list}</ul>`, many, publish, more);
		const shown = (href: string) => {
			const [page = ""] = (flat?.html(href) ?? "").split("<template");
			expect(page).toStartWith(`<ul>${link("/m/").slice(0, 16)}`);
			expect(page).toContain("<li><i>Título</i></li>");
			expect(page.split("aria-current").length).toBeLessThanOrEqual(2);
			return Array.from(page.split("</i></li>")[1]?.matchAll(/href="\/m\/(\d+)\/"( aria-current)?/g) ?? [], ([, i, current]) => (current ? `(${i})` : i));
		};
		const numbers = (from: number, to: number, current: number) =>
			Array.from({ length: to - from }, (_, i) => (from + i === current ? `(${current})` : `${from + i}`));
		expect(shown("/m/0/")).toEqual(numbers(0, 101, 0));
		expect(shown("/m/")).toEqual(numbers(0, 101, -1));
		expect(shown("/m/512/")).toEqual(numbers(449, 601, 512));
		expect(shown("/m/549/")).toEqual(numbers(449, 601, 549));
		expect(shown("/m/1019/")).toEqual(numbers(949, 1020, 1019));
	});

	test("does the same inside a group", () => {
		const inside = Array.from({ length: 700 }, (_, i): NavItem => ({ type: "link", title: "x", href: `/a/${i}/` }));
		const list = inside.map((item) => link(item.href ?? "")).join("");
		const both = `<ul>${group("0", "/a/", list)}${group("1", "/b/", html("/b/"))}</ul>`;
		const page = SplitSidebar.of(both, [{ type: "group", label: "A", href: "/a/", items: inside }], publish, more)?.html("/a/400/") ?? "";
		expect(count(page)).toBe(1 + 150 + 1 + 1);
		expect(page).toContain(`${more("before", "/a/349/")}${link("/a/350/")}`);
		expect(page).toContain(`${link("/a/499/")}${more("after", "/a/500/")}</ul></details>`);
	});

	test("does the same with many groups, and keeps the open one", () => {
		const pages = (i: number) => Array.from({ length: 5 }, (_, n): NavItem => ({ type: "link", title: "x", href: `/g${i}/${n}/` }));
		const many = Array.from({ length: 400 }, (_, i): NavItem => ({ type: "group", label: "G", href: `/g${i}/`, items: pages(i) }));
		const list = many.map((_, i) => group(`${i}`, `/g${i}/`, pages(i).map((item) => link(item.href ?? "")).join(""))).join("");
		const large = SplitSidebar.of(`<ul>${list}</ul>`, many, publish, more);
		for (const href of ["/g210/", "/g210/0/", "/g210/4/"]) {
			const page = large?.html(href) ?? "";
			expect(page.match(/<details/g)).toHaveLength(150);
			expect(page.match(/ open>/g)).toHaveLength(1);
			expect(page).toContain(`href="${href}" aria-current="page"`);
			expect(page).toStartWith(`<ul>${more("before", "/g149/")}<li><a class="t" href="/g150/">`);
			expect(page).toContain(`${more("after", "/g300/")}</ul><template`);
		}
		expect(large?.html("/elsewhere/").match(/<details/g)).toHaveLength(100);
	});
});
