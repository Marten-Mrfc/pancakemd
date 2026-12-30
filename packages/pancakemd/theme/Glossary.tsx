import type { ComponentProps, GlossaryEntry, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { plainText } from "./html";

const Icon = component("Icon");
const OTHER = "#";
/** A shorter list is seen whole, so jumping to a letter would only add to it. */
const LETTERS_FROM = 8;

/** Every term of content/glossary, by letter, with a filter and the pages that use it. */
export default function Glossary(_props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const entries = context.page.glossary ?? [];
	if (entries.length === 0) {
		context.warn("<Glossary /> has nothing to show", "Add one page per term in content/glossary/, such as content/glossary/widget.md");
		return null;
	}
	const sorted = [...entries].sort((a, b) => a.title.localeCompare(b.title));
	const letters = Map.groupBy(sorted, (entry) => letterOf(entry.title));
	return (
		<div class="pc-glossary">
			<div class="pc-glossary-tools">
				<label class="pc-glossary-filter">
					<Icon name="search" />
					<input type="search" placeholder={t("glossary.filter")} aria-label={t("glossary.filter")} autocomplete="off" spellcheck="false" />
				</label>
				{sorted.length >= LETTERS_FROM && (
					<nav class="pc-glossary-letters" aria-label={t("glossary.letters")}>
						{[...letters.keys()].map((letter) => (
							<a href={`#${anchorOf(letter)}`}>{letter}</a>
						))}
					</nav>
				)}
			</div>
			<p class="pc-glossary-count" role="status" />
			{[...letters].map(([letter, group]) => (
				<section class="pc-glossary-group" id={anchorOf(letter)} aria-label={letter}>
					<p class="pc-glossary-letter" aria-hidden="true">
						{letter}
					</p>
					<dl>
						{group.map((entry) => (
							<Entry entry={entry} context={context} />
						))}
					</dl>
				</section>
			))}
		</div>
	);
}

function Entry({ entry, context }: { entry: GlossaryEntry; context: RenderContext }) {
	const summary = context.render(entry);
	const words = [entry.title, ...entry.aliases, plainText(summary.value)].join(" ").toLowerCase();
	return (
		<div class="pc-glossary-entry" id={`term-${entry.id}`} data-words={words}>
			<dt>
				<a href={entry.href}>{entry.title}</a>
				{entry.aliases.length > 0 && <span class="pc-glossary-aliases">{context.t("glossary.also", { names: entry.aliases.join(", ") })}</span>}
			</dt>
			<dd>
				{summary}
				{entry.usedBy.length > 0 && (
					<p class="pc-glossary-uses">
						{context.t("glossary.used")}{" "}
						{entry.usedBy.map((page, i) => (
							<>
								{i > 0 && ", "}
								<a href={page.href}>{page.title}</a>
							</>
						))}
					</p>
				)}
			</dd>
		</div>
	);
}

function letterOf(title: string): string {
	const letter = title.trim().normalize("NFD").charAt(0).toUpperCase();
	return /\p{L}/u.test(letter) ? letter : OTHER;
}

function anchorOf(letter: string): string {
	return letter === OTHER ? "letter-other" : `letter-${letter.toLowerCase()}`;
}
