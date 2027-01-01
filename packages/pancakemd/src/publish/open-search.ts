import type { ResolvedConfig } from "../config";
import { escape } from "../jsx-runtime";

/** Short names are cut off at this length by the standard. */
const LONGEST = 16;

/**
 * Lets a browser search the site from its address bar: https://github.com/dewitt/opensearch. The address with `?search=`
 * opens the search box, so it also works as a link.
 */
export function openSearchFiles({ site, base, title, search }: ResolvedConfig): [name: string, text: string][] {
	if (!site || !search) {
		return [];
	}
	const name = title.length > LONGEST ? title.slice(0, LONGEST).trim() : title;
	const text = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">',
		`<ShortName>${escape(name)}</ShortName>`,
		`<Description>${escape(title)}</Description>`,
		"<InputEncoding>UTF-8</InputEncoding>",
		`<Url type="text/html" template="${escape(`${site}${base}?search={searchTerms}`)}"/>`,
		"</OpenSearchDescription>\n",
	].join("\n");
	return [["opensearch.xml", text]];
}
