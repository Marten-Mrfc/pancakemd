import { type ComponentProps, type Html, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml } from "pancakemd/theme/lib/html";

const Icon = component("Icon");

/** What each fact looks like, in the order of the list. The search results, the address and the message are what PancakeMD really says. */
const PICTURES: [name: string, picture: () => Html][] = [
	["search", Search],
	["api", Api],
	["links", Links],
	["weight", () => <b class="fact-large">37 kB</b>],
	["versions", Versions],
	["keys", Keys],
	["ai", Ai],
	["share", Share],
];

/** A list of links with a sentence after each, and a picture that shows it. */
export default function Facts(props: ComponentProps) {
	const [list] = parseHtml(props.children?.value ?? "");
	return (
		<ul class="facts">
			{parseHtml(list?.inner ?? "").map(({ inner }, i) => {
				const [name = "", picture] = PICTURES[i] ?? [];
				const end = inner.indexOf("</a>") + 4;
				return (
					<li class={`fact fact-${name}`}>
						<div class="fact-picture" aria-hidden="true">
							{picture?.()}
						</div>
						<h3>{raw(inner.slice(0, end))}</h3>
						<p>{raw(inner.slice(end))}</p>
					</li>
				);
			})}
		</ul>
	);
}

function Search(): Html {
	return (
		<div class="fact-sheet">
			<div class="fact-field">
				<Icon name="search" /> <span>shedule</span>
			</div>
			<div class="fact-hit">
				<b>
					<mark>Scheduling</mark>
				</b>
				<span>Run a job later, or again and again.</span>
			</div>
			<div class="fact-hit">
				<b>
					Change the <mark>schedule</mark>
				</b>
				<span>Retries</span>
			</div>
		</div>
	);
}

function Api(): Html {
	return (
		<>
			<div class="fact-endpoint">
				<b>POST</b> /shipments
			</div>
			<div class="fact-tabs">
				{["curl", "JavaScript", "Python", "Go", "PHP", "Ruby", "Java"].map((language) => <span>{language}</span>)}
			</div>
			<pre>
				{'{\n  "id": "shp_8K2m",\n  "status": "booked"\n}'}
			</pre>
			<div class="fact-status">201 Created</div>
		</>
	);
}

function Links(): Html {
	return (
		<pre>
			<i>▲</i> links to ./guide/setpu.md, which does not exist{"\n  content/index.md:3:18\n  3 │ Read [the setup]("}
			<u>./guide/setpu.md</u>
			{") first.\n    ╰ Did you mean "}
			<b>./guide/setup.md</b>?
		</pre>
	);
}

function Versions(): Html {
	return (
		<>
			<div class="fact-list">
				<b>v3</b>
				<span>v2</span>
				<span>v1</span>
			</div>
			<div class="fact-list">
				<b>English</b>
				<span>Nederlands</span>
				<span>日本語</span>
			</div>
		</>
	);
}

function Keys(): Html {
	return <>{["Tab", "↵", "Esc", "/"].map((key) => <kbd>{key}</kbd>)}</>;
}

function Ai(): Html {
	return (
		<div class="fact-files">
			{["llms.txt", "guide/install.md", "guide/retries.md"].map((file) => <span>{file}</span>)}
		</div>
	);
}

function Share(): Html {
	return (
		<div class="fact-card">
			<b>Retries</b>
			<span>What happens when a job fails, and how to change it.</span>
		</div>
	);
}
