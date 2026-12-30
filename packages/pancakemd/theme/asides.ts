export interface AsideKind {
	tone: string;
	icon: string;
}

/** The title of each kind is the interface text "aside.<name>". */
export const ASIDES: Record<string, AsideKind> = {
	info: { tone: "info", icon: "info" },
	important: { tone: "info", icon: "message-circle-warning" },
	note: { tone: "note", icon: "inbox" },
	tip: { tone: "tip", icon: "lightbulb" },
	success: { tone: "success", icon: "circle-check" },
	warning: { tone: "warning", icon: "triangle-alert" },
	caution: { tone: "warning", icon: "octagon-alert" },
	danger: { tone: "danger", icon: "octagon-alert" },
	example: { tone: "special", icon: "code" },
	experimental: { tone: "experimental", icon: "flask-conical" },
	deprecated: { tone: "note", icon: "archive" },
	bug: { tone: "note", icon: "bug" },
	performance: { tone: "info", icon: "zap" },
};
