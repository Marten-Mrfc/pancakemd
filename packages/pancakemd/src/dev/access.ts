const LOCAL_HOST = /^(?:(?:[\w-]+\.)*localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/i;

/**
 * A server for this computer only answers under a local name. Another website can point a name of its own at this
 * computer, and the browser would then let it read every page, also the drafts.
 */
export function isExpectedHost(request: Request, hostname: string): boolean {
	return !LOCAL_HOST.test(hostname) || isLocal(request);
}

/** Whether a page of this server asks. Without an origin it is not a browser. */
export function isOwnOrigin(request: Request): boolean {
	const origin = request.headers.get("origin");
	return origin === null || URL.parse(origin)?.host === request.headers.get("host");
}

/** Other websites and computers can send requests too, so opening files is only for pages of this server on this computer. */
export function mayOpenFiles(request: Request): boolean {
	return isLocal(request) && request.headers.has("origin") && isOwnOrigin(request);
}

function isLocal(request: Request): boolean {
	return LOCAL_HOST.test(request.headers.get("host") ?? "");
}
