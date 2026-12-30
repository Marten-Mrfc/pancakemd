import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { methodTone } from "./http";
import { uid } from "./uid";

const Badge = component("Badge");
const CopyButton = component("CopyButton");
const Icon = component("Icon");

/** Where a value goes, with the heading above it, in the order of the reference. */
const PLACES = [
	["path", "api.path"],
	["query", "api.query"],
	["header", "api.headers"],
	["form", "api.body"],
	["part", "api.body"],
] as const;

interface Field {
	name: string;
	in: string;
	type?: string;
	options?: string[];
	required?: boolean;
	value?: string;
	hint?: string;
	joined?: boolean;
	deep?: boolean;
	prefix?: string;
}

interface ApiRequest {
	title: string;
	method: string;
	path: string;
	servers: string[];
	auth: Field[];
	fields: Field[];
	body?: { type: string; text: string; json?: boolean };
}

/** What the script says. Texts it asks for itself would be in the script of every page. */
const words = (t: RenderContext["t"]) => ({
	send: t("request.send"),
	missing: t("request.missing"),
	cancel: t("request.cancel"),
	json: t("request.json"),
	object: t("request.object"),
	invalid: t("request.invalid"),
	failed: t("request.failed"),
	empty: t("request.empty"),
	save: t("request.save"),
	cut: t("request.cut"),
});

export type RequestWords = ReturnType<typeof words>;

/** A button with a window in which readers fill in a request and send it. PancakeMD adds it to endpoints unless `api.console` is off. */
export default function RequestForm(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const request = JSON.parse(String(props.request)) as ApiRequest;
	const { title, method, path, servers, auth, fields, body } = request;
	const id = uid(context, "request");
	const groups = PLACES.map(([place, name]) => ({ name, list: fields.filter((field) => field.in === place) }));
	return (
		<>
			<button type="button" class="pc-request-open" command="show-modal" commandfor={id}>
				<Icon name="play" />
				<span>{t("request")}</span>
			</button>
			<dialog class="pc-request" id={id} aria-labelledby={`${id}-title`} closedby="any">
					<h2 class="pc-request-name pc-sr" id={`${id}-title`} tabindex="-1" autofocus>
						{t("request")}: {title}
					</h2>
				<form class="pc-request-form" data-method={method} data-path={path} data-words={JSON.stringify(words(t))}>
					<div class="pc-request-bar">
						<div class="pc-request-address">
							<Badge label={method} tone={methodTone(method)} plain />
							{servers.length > 1 ? (
								<select class="pc-request-server" aria-label={t("request.server")}>
									{servers.map((server) => (
										<option>{server}</option>
									))}
								</select>
							) : (
								<>
									<input type="hidden" class="pc-request-server" value={servers[0]} />
									<span class="pc-request-base">{servers[0]?.replace(/\/$/, "")}</span>
								</>
							)}
							<span class="pc-request-url" role="group" tabindex="0" aria-label={t("request.address")}>
								{path}
							</span>
						</div>
						<button type="submit" class="pc-request-send">
							{t("request.send")}
						</button>
						<button type="button" class="pc-request-close" command="close" commandfor={id} aria-label={t("request.close")}>
							<Icon name="x" />
						</button>
					</div>
					<div class="pc-request-panes">
						<div class="pc-request-values">
							{auth.length > 0 && (
								<fieldset>
									<legend>{t("api.authorization")}</legend>
									{auth.map((field, i) => (
										<Input id={`${id}-auth-${i}`} field={field} context={context} isSecret />
									))}
									<label class="pc-request-keep">
										<input type="checkbox" autocomplete="off" />
										{t("request.keep")}
									</label>
								</fieldset>
							)}
							{groups.map(
								({ name, list }) =>
									list.length > 0 && (
										<fieldset>
											<legend>{t(name)}</legend>
											{list.map((field) => (
												<Input id={`${id}-${fields.indexOf(field)}`} field={field} context={context} />
											))}
										</fieldset>
									),
							)}
							{body && (
								<fieldset>
									<legend>
										<label for={`${id}-body`}>{t("request.body")}</label> <span>{body.type}</span>
									</legend>
									<textarea
										id={`${id}-body`}
										class="pc-request-body"
										spellcheck="false"
										autocapitalize="off"
										data-type={body.type}
										data-json={body.json ? "" : undefined}
									>
										{body.text}
									</textarea>
								</fieldset>
							)}
							<button type="button" class="pc-request-curl">
								<Icon name="terminal" />
								{t("request.curl")}
							</button>
						</div>
						<div class="pc-request-result">
							<div class="pc-request-facts">
								<p class="pc-request-title">{t("api.response")}</p>
								<p class="pc-request-status" role="status" />
							</div>
							<p class="pc-request-note">{t("request.note")}</p>
							<div class="pc-request-answer" hidden>
								<details class="pc-request-headers">
									<summary>
										<Icon name="chevron-right" class="pc-chevron" />
										{t("request.headers")}
									</summary>
									<pre class="pc-request-output" />
								</details>
								<div class="pc-request-content">
									<CopyButton label={t("request.copy")} />
									<pre class="pc-request-output" tabindex="0" aria-label={t("api.response")} role="group" />
								</div>
							</div>
						</div>
					</div>
				</form>
			</dialog>
		</>
	);
}

function Input({ id, field, context, isSecret = false }: { id: string; field: Field; context: RenderContext; isSecret?: boolean }) {
	const { t } = context;
	const { name, options = [], required, value, hint, type } = field;
	const data = {
		"data-name": name,
		"data-in": field.in,
		"data-type": type,
		"data-joined": field.joined ? "" : undefined,
		"data-deep": field.deep ? "" : undefined,
		"data-prefix": field.prefix,
	};
	const isChoice = options.length > 0 && !type;
	const about = type === "array" ? `${id}-about` : undefined;
	return (
		<div class="pc-request-field">
			<label for={id}>
				<code>{name}</code> <span>{required ? t("field.required") : field.prefix}</span>
			</label>
			{isChoice ? (
				<select id={id} required={required} {...data}>
					{!required && <option value="">—</option>}
					{options.map((option) => (
						<option selected={option === value}>{option}</option>
					))}
				</select>
			) : (
				<input
					id={id}
					type={type === "file" ? "file" : "text"}
					class={isSecret ? "pc-request-secret" : undefined}
					required={required}
					value={value}
					placeholder={hint}
					aria-describedby={about}
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					{...data}
				/>
			)}
			{about && (
				<p class="pc-request-about" id={about}>
					{t("request.list")}
				</p>
			)}
		</div>
	);
}
