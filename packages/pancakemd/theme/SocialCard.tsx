import type { RenderContext, SocialCardProps } from "pancakemd";
import { wrapText } from "./social-text";

const WIDTH = 1200;
const HEIGHT = 630;
const EDGE = 80;
const FONT = "PancakeMD Sans";
const INK = "#1b1a18";
const QUIET = "#5b5953";
const LINE = "#dfddd6";
const RIBBON = 20;

/** The picture people see when they share a link. It becomes a PNG, so it can only use SVG. */
export default function SocialCard({ site, title, section, description, accent }: SocialCardProps, _context: RenderContext) {
	const room = WIDTH - EDGE * 2;
	const size = title.length > 60 ? 60 : title.length > 28 ? 74 : 92;
	const lines = wrapText(title, size, room, 3);
	const about = description ? wrapText(description, 32, room - 120, lines.length > 2 ? 1 : 2) : [];
	const top = 146 + size;
	const below = top + (lines.length - 1) * size * 1.08 + 68;
	const host = site.origin?.replace(/^https?:\/\//, "");
	return (
		<svg xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} font-family={FONT}>
			<rect width={WIDTH} height={HEIGHT} fill="#ffffff" />
			<rect width={RIBBON} height={HEIGHT} fill={accent} />
			<text x={EDGE} y="92" font-size="30" font-weight="700" fill={INK}>
				{wrapText(site.title, 30, 560, 1)[0]}
			</text>
			{section && (
				<text x={WIDTH - EDGE} y="92" font-size="28" text-anchor="end" fill={QUIET}>
					{wrapText(section, 28, 400, 1)[0]}
				</text>
			)}
			<rect x={EDGE} y="122" width={room} height="4" fill={INK} />
			{lines.map((line, i) => (
				<text x={EDGE} y={top + i * size * 1.08} font-size={size} font-weight="700" letter-spacing={-size * 0.022} fill={INK}>
					{line}
				</text>
			))}
			{about.map((line, i) => (
				<text x={EDGE} y={below + i * 45} font-size="32" fill={QUIET}>
					{line}
				</text>
			))}
			{host && (
				<>
					<rect x={EDGE} y="528" width={room} height="2" fill={LINE} />
					<text x={EDGE} y="572" font-size="26" fill={QUIET}>
						{wrapText(host, 26, room, 1)[0]}
					</text>
				</>
			)}
		</svg>
	);
}
