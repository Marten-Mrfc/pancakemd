export interface Bulb {
	name: string;
	level: number;
}

// #region dim
export function dim(bulb: Bulb, by = 10): Bulb {
	return { ...bulb, level: Math.max(0, bulb.level - by) };
}
// #endregion dim
