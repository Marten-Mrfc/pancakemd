/** How the enlarged image lies on the screen, measured from the middle. */
export interface View {
	scale: number;
	x: number;
	y: number;
}

export interface Limits {
	width: number;
	height: number;
	screenWidth: number;
	screenHeight: number;
	/** Width of the image file. */
	natural: number;
}

const SMALLEST_MAXIMUM = 3;
const WHEEL_SPEED = 0.0022;
const LINE_PX = 16;

/** Changes the scale and keeps the point under the pointer where it is. */
export function zoomAt(view: View, scale: number, point: { x: number; y: number }): View {
	const next = Math.max(1, scale);
	const ratio = next / view.scale;
	return { scale: next, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

/** Between the fitted size and twice the real size, and never with empty space beside an image that could fill it. */
export function clampView(view: View, limits: Limits): View {
	const most = Math.max(SMALLEST_MAXIMUM, (2 * limits.natural) / limits.width);
	const scale = Math.min(most, Math.max(1, view.scale));
	const reachX = Math.max(0, (limits.width * scale - limits.screenWidth) / 2);
	const reachY = Math.max(0, (limits.height * scale - limits.screenHeight) / 2);
	return { scale, x: Math.min(reachX, Math.max(-reachX, view.x)), y: Math.min(reachY, Math.max(-reachY, view.y)) };
}

export function wheelScale(event: { deltaY: number; deltaMode: number; ctrlKey: boolean }): number {
	const pixels = event.deltaMode === 1 ? event.deltaY * LINE_PX : event.deltaY;
	return Math.exp(-pixels * WHEEL_SPEED * (event.ctrlKey ? 4 : 1));
}
