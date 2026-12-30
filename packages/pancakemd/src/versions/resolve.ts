import type { UserConfig, VersionConfig, VersionStatus } from "../types";

export interface ResolvedVersion {
	label: string;
	/** Folder in the output and first part of the address. Empty for the current version. */
	path: string;
	status: VersionStatus;
	/** Tag, branch or commit with the content. */
	ref?: string;
	/** Content folder in that commit, when it differs from today. */
	content?: string;
	/** Address of a version that is published somewhere else. */
	href?: string;
}

const EXAMPLE = 'versions: [{ label: "2.0" }, { label: "1.0", ref: "v1.0.3" }]';

/** The versions as listed: the ones above the current version are still to come, the ones below it are old. */
export function resolveVersions(list: UserConfig["versions"]): ResolvedVersion[] {
	if (!list?.length) {
		return [];
	}
	const versions = list.map((entry): VersionConfig => (typeof entry === "string" ? { label: entry.replace(/^v(?=\d)/, ""), ref: entry } : entry));
	const current = versions.findIndex(({ ref, href }) => !ref && !href);
	if (current < 0 || versions.findLastIndex(({ ref, href }) => !ref && !href) !== current) {
		throw new Error(`"versions" needs exactly one entry without "ref", which is the content folder. Example: ${EXAMPLE}`);
	}
	const resolved = versions.map((version, i): ResolvedVersion => {
		if (!version.label) {
			throw new Error(`Every entry in "versions" needs a "label". Example: ${EXAMPLE}`);
		}
		const status = i === current ? "current" : i < current ? "next" : "old";
		return { ...version, status, path: i === current ? "" : pathOf(version) };
	});
	const twice = resolved.find(({ path }, i) => resolved.findIndex((other) => other.path === path) !== i);
	if (twice) {
		throw new Error(`Two versions would be published at "${twice.path}". Give one of them another "path" in "versions".`);
	}
	return resolved;
}

function pathOf({ label, path }: VersionConfig): string {
	const folder = (path ?? label).trim().replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "").toLowerCase();
	if (!folder || folder === "node_modules" || folder.startsWith("_")) {
		throw new Error(`The version "${label}" cannot be a folder name. Add a "path" to it, such as path: "v1".`);
	}
	return folder;
}
