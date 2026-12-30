import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";

const Button = component("Button");

const OWN_REPO = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/edit\//;
const REPO = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;

/**
 * A button for the newest release: ":download[For Windows]{file=setup.exe}". GitHub sends the address on to the
 * latest version, so the button stays right without building the site again.
 */
export default function Download(props: ComponentProps, context: RenderContext) {
	const { site, t, warn } = context;
	const repo = props.repo ? REPO.exec(String(props.repo))?.[1] : OWN_REPO.exec(site.editLink ?? "")?.[1];
	if (!repo) {
		warn("a :download does not know which GitHub repository", "Write :download[Text]{repo=owner/name}");
		return labelHtml(props);
	}
	const latest = `https://github.com/${repo}/releases/latest`;
	return (
		<Button
			labelHtml={labelHtml(props, t("download"))}
			href={props.file ? `${latest}/download/${encodeURIComponent(String(props.file))}` : latest}
			icon={props.icon ?? "download"}
			quiet={props.quiet}
		/>
	);
}
