import { type LayoutProps, raw } from "pancakemd";
import frame from "./home/frame.css" with { type: "text" };

/** The home page has a frame of its own, and no other page should carry the styles for it. */
export default function HomeFrame({ page }: LayoutProps) {
	return page.route === "/" && <style>{raw(frame)}</style>;
}
