const LOCAL_HOST = /^(?:(?:[\w-]+\.)*localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/i;
const LOCAL_ADDRESS = /^(?:::1|(?:::ffff:)?127(?:\.\d+){3})$/i;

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

/**
 * Other websites and computers can send requests too, so opening and changing files is only for pages of this server on
 * this computer. With `--host` another computer can write any name in its request, so where it comes from counts too.
 */
export function mayOpenFiles(request: Request, address: string | undefined): boolean {
	return LOCAL_ADDRESS.test(address ?? "") && isLocal(request) && request.headers.has("origin") && isOwnOrigin(request);
}

function isLocal(request: Request): boolean {
	return LOCAL_HOST.test(request.headers.get("host") ?? "");
}
