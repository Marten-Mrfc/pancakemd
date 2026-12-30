type PageEvent = Event & { viewTransition?: ViewTransition & { types: Set<string> }; activation?: { entry?: { url?: string } } };

/**
 * Names the step between the landing page and the docs, so that the landing page can lift off the page below it
 * ("pc-home" with "pc-lift") or come back down over it ("pc-home"). The next page cannot see what the last one was, so
 * the last one leaves a note for it. Runs inside the page, in the head.
 */
export function liftHome(): void {
	const isHome = () => Boolean(document.querySelector("[data-pc-layout=home]"));
	const name = (event: PageEvent, isLeaving: boolean, isComing: boolean) => {
		if (isLeaving !== isComing) {
			event.viewTransition?.types.add("pc-home");
			isLeaving && event.viewTransition?.types.add("pc-lift");
		}
	};
	addEventListener("pageswap", (event: PageEvent) => {
		const next = event.activation?.entry?.url;
		name(event, isHome(), Boolean(next) && new URL(next as string).pathname === document.querySelector<HTMLAnchorElement>("a.pc-brand")?.pathname);
		try {
			sessionStorage.setItem("pc-home", String(isHome()));
		} catch {}
	});
	addEventListener("pagereveal", (event: PageEvent) => {
		try {
			name(event, sessionStorage.getItem("pc-home") === "true", isHome());
		} catch {}
	});
}
