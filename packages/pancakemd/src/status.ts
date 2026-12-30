import { color } from "./log";
import { atOnce, hideCursor, restoreTerminal, showCursor, showProgress } from "./terminal";

const FRAMES = [..."⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"];
/** Most builds are done before this, and a line that flashes by only distracts. */
const PATIENCE = 400;
const FRAME_TIME = 80;

/** A line about what is happening, for work that takes long, where somebody is watching. Returns what takes it away. */
export function showStatus(text: () => string): () => void {
	let timer: Timer | undefined;
	let frame = 0;
	const draw = () => process.stdout.write(atOnce(`\r\x1b[K  ${color.accent(FRAMES[frame++ % FRAMES.length] as string)} ${text()}`));
	/** The system would stop the program without giving the terminal back. */
	const interrupted = () => {
		process.stdout.write("\r\x1b[K");
		restoreTerminal();
		process.exit(130);
	};
	const patience = setTimeout(() => {
		if (process.stdout.isTTY && !process.env.CI) {
			process.once("SIGINT", interrupted);
			hideCursor();
			showProgress("busy");
			draw();
			timer = setInterval(draw, FRAME_TIME);
		}
	}, PATIENCE);
	return () => {
		clearTimeout(patience);
		if (timer) {
			clearInterval(timer);
			timer = undefined;
			process.off("SIGINT", interrupted);
			process.stdout.write("\r\x1b[K");
			showProgress("none");
			showCursor();
		}
	};
}
