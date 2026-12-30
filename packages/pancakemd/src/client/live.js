import { noteFixed, noteStopped } from "./note.js";
import { hideOverlay, showOverlay } from "./overlay.js";
import { highlight, patch, patchBlocks, patchBody, runNewScripts } from "./patch.js";
import { followsEdits, updateToolbar } from "./toolbar.js";

const endpoint = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/__pancakemd/live`;
const RECONNECT_DELAY = 500;
/** A restart takes less than this, and needs no words. */
const STOPPED_AFTER = 2000;
/** The text of the page. The server looks for it in the same place. */
const TEXT = '[data-pc-region="main"] .pc-content';

let socket;
let stopped;

const detailsOf = (page) => JSON.parse(page.getElementById("pc-dev")?.textContent ?? '{"problems":[]}');

/** Shows what is wrong with the page. */
function showProblems(details) {
	const errors = details.problems.filter((problem) => problem.breaksPage);
	updateToolbar(details);
	if (errors.length === 0) {
		if (hideOverlay()) {
			noteFixed();
		}
		return;
	}
	showOverlay(errors);
}

function fragmentOf(html) {
	const template = document.createElement("template");
	template.innerHTML = html;
	return template.content;
}

/** Brings the page up to date with the parts that the server says are different. */
function updatePage({ details, title, regions, blocks, body, whole }) {
	const started = performance.now();
	showProblems(details);
	const changed = [];
	const text = document.querySelector(TEXT);
	for (const { name, before, after } of regions) {
		const region = document.querySelector(`[data-pc-region="${CSS.escape(name)}"]`);
		if (region) {
			changed.push(...patch(region, fragmentOf(before), fragmentOf(after), whole));
			runNewScripts(region);
		}
	}
	if (blocks) {
		const added = text && text === document.querySelector(TEXT) && patchBlocks(text, { ...blocks, before: fragmentOf(blocks.before), after: fragmentOf(blocks.after) }, whole);
		if (!added) {
			socket.send(JSON.stringify({ isLost: true }));
			return;
		}
		changed.push(...added);
		runNewScripts(text);
	}
	if (body && !patchBody(document.body, fragmentOf(body.before), fragmentOf(body.after))) {
		location.reload();
		return;
	}
	const shown = document.querySelector("head > title");
	if (shown && shown.innerHTML !== title) {
		shown.innerHTML = title;
	}
	if (regions.length === 0 && !body && !blocks) {
		return;
	}
	document.dispatchEvent(new CustomEvent("pancakemd:update"));
	highlight(changed);
	console.debug(`[pancakemd] page updated in ${(performance.now() - started).toFixed(1)} ms`);
}

/** The styles come with the message and take the place of the stylesheet, so they show in the next frame. */
function updateStyles({ path, css }) {
	const link = document.querySelector(`link[rel="stylesheet"][href*="/${path}"]`);
	const style = document.querySelector(`style[data-pc-live="${path}"]`) ?? document.createElement("style");
	style.dataset.pcLive = path;
	style.textContent = css;
	link?.replaceWith(style);
}

function reloadAsset(path) {
	for (const element of document.querySelectorAll('img, video, audio, source, link[rel="stylesheet"]')) {
		const address = element.matches("link") ? "href" : "src";
		const url = new URL(element[address] || location.href);
		if (decodeURIComponent(url.pathname) === path) {
			url.searchParams.set("v", Date.now().toString());
			element[address] = url.toString();
		}
	}
}

const handlers = {
	css: updateStyles,
	reload: () => location.reload(),
	asset: ({ path }) => reloadAsset(path),
	page: updatePage,
	saved: ({ path }) => {
		if (path && path !== decodeURIComponent(location.pathname) && followsEdits()) {
			location.href = path;
		}
	},
};

function connect(isReconnect) {
	socket = new WebSocket(endpoint);
	socket.onopen = () => {
		clearTimeout(stopped);
		if (isReconnect) {
			location.reload();
			return;
		}
		const { version, assets } = detailsOf(document);
		socket.send(JSON.stringify({ path: location.pathname, version, assets }));
	};
	socket.onmessage = (event) => {
		const message = JSON.parse(event.data);
		handlers[message.type]?.(message);
	};
	socket.onclose = () => {
		stopped ??= setTimeout(noteStopped, STOPPED_AFTER);
		setTimeout(() => connect(true), RECONNECT_DELAY);
	};
}

showProblems(detailsOf(document));
connect(false);
