import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { fileName } from "./file-name";
import { foldText } from "./fold-text";

const CopyButton = component("CopyButton");

const LEVELS = ["error", "warn", "info", "debug"];
const WORTH_FILTERING = 8;

export default function Log(props: ComponentProps, { t }: RenderContext) {
	const title = props.title ? String(props.title) : undefined;
	const counts = (props.counts ?? {}) as Record<string, number>;
	const present = LEVELS.filter((level) => (counts[level] ?? 0) > 0);
	const lines = Number(props.lines ?? 0);
	const filters = lines >= WORTH_FILTERING && present.length > 1;
	return (
		<figure class="pc-code pc-log" data-lang="log" data-titled="">
			<figcaption class="pc-code-title">
				{fileName(title ?? t("log"))}
			</figcaption>
			{filters && (
				<div class="pc-log-bar" role="group" aria-label={t("log.filter")}>
					{present.map((level) => (
						<button type="button" class="pc-log-filter" data-level={level} aria-pressed="false">
							{t(`log.${level}`, { count: counts[level] ?? 0 })}
						</button>
					))}
					{(counts.error ?? 0) > 0 && (
						<button type="button" class="pc-log-jump">
							{t(counts.error === 1 ? "log.jump" : "log.next")}
						</button>
					)}
				</div>
			)}
			{raw(foldText(String(props.html ?? ""), t))}
			<div class="pc-code-tools">
				{String(props.code ?? "").trim() !== "" && <CopyButton label={t("copy.log")} />}
			</div>
		</figure>
	);
}
