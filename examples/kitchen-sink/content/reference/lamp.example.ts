import type { Colour } from "./colour";

export interface LampConfig extends Named {
	/** Pin that the lamp is connected to. */
	pin: number;
	/**
	 * Light level at the start, from 0 to 100.
	 * @default 100
	 */
	level?: number;
	/** What happens when the network is gone. */
	offline?: "keep" | "off";
	/** A colour, or one for each part of the day. */
	colour?: Colour | { day: string; night: string };
	/** Changes at a fixed time. */
	schedule?: Change[];
	/**
	 * Lamps that follow this one.
	 * @deprecated Use a scene.
	 */
	followers?: string[];
	/** Runs after each change. */
	onChange?: (level: number) => void;
	/** @internal */
	serial?: string;
}

export interface Change {
	/** Time of day, such as `"07:30"`. */
	at: string;
	level: number;
	/** Other changes that start together with this one. */
	then?: Change[];
}

interface Named {
	/** Name in the app. */
	name: string;
}
