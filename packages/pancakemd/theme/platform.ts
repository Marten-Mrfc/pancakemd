/** Runs while the page is parsed, so the right keys and tabs are there before the first paint. */
export const PLATFORM_SCRIPT =
	'document.documentElement.dataset.pcOs=/mac|iphone|ipad/i.test(navigator.platform)?"mac":/win/i.test(navigator.platform)?"windows":"linux"';
