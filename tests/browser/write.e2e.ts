import { expect, test } from "../support/dev-site";

const SOURCE = "---\ntitle: Lamps\n---\n\nThe porch is *dark*.\n\n- One\n- Two\n\n## Lights out\n\n<Probe />\n";

test("a text on the page can be changed there, and goes in the file", async ({ page, startDev }) => {
	const site = await startDev({ "content/index.md": SOURCE, "components/Probe.tsx": "export default () => <p>Made by code alone</p>;\n" });
	await page.goto(site.url);
	await page.getByRole("button", { name: "PancakeMD dev tools" }).click();
	await page.getByRole("button", { name: "Write on the page" }).click();
	await page.getByText("The porch is dark.").click();
	const box = page.getByRole("textbox", { name: "Markdown" });
	await expect(box).toHaveValue("The porch is *dark*.");
	await expect(box).toBeFocused();
	await box.fill("The porch is *light*.\n\nAnd warm.");
	await box.press("Control+Enter");
	await expect(box).toBeHidden();
	await expect(page.getByText("The porch is light.")).toBeVisible();
	await expect(page.getByText("And warm.")).toBeVisible();

	await page.getByText("Two", { exact: true }).click();
	await expect(box).toHaveValue("- Two");
	site.write("content/index.md", SOURCE.replace("- Two", "- Three"));
	await box.fill("- Four");
	await page.getByRole("button", { name: "Save" }).click();
	await expect(page.getByText("The file changed in the meantime")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByText("Press Escape again")).toBeVisible();
	await expect(box).toHaveValue("- Four");
	await page.keyboard.press("Escape");
	await expect(box).toBeHidden();

	await page.getByText("Made by code alone").click();
	await expect(page.getByText("is not in the file of the page")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(page.getByText("Click a text to change it")).toBeHidden();

	await page.getByRole("heading", { name: "Lights out" }).click({ modifiers: ["Alt"] });
	await expect(box).toHaveValue("## Lights out");
	await page.keyboard.press("Escape");

	await page.getByRole("heading", { name: "Lamps" }).click({ modifiers: ["Alt"] });
	await box.fill("Lanterns");
	await box.press("Control+Enter");
	await expect(page.getByRole("heading", { name: "Lanterns" })).toBeVisible();
});

test("another website cannot change a file", async ({ page, startDev }) => {
	const site = await startDev({ "content/index.md": SOURCE });
	const answer = await page.request.post(`${site.url}__pancakemd/text`, { headers: { origin: "https://example.com" }, data: { file: "x", text: "x", tag: "p" } });
	expect(answer.status()).toBe(403);
});

test("a broken link leads to a button that makes the page", async ({ page, startDev, pageErrors }) => {
	const site = await startDev({ "content/index.md": "---\ntitle: Home\n---\n\nRead [how to set up](./guide/setup.md).\n" });
	await page.goto(site.url);
	await page.getByRole("link", { name: "how to set up" }).click();
	await page.getByRole("button", { name: "Make guide/setup.md" }).click();
	await expect(page.getByRole("heading", { name: "how to set up" })).toBeVisible();
	await expect(page.getByText("This page is not there yet.")).toBeHidden();
	await page.getByText("Write here.").click({ modifiers: ["Alt"] });
	await expect(page.getByRole("textbox", { name: "Markdown" })).toHaveValue("Write here.");
	expect(pageErrors.every((error) => error.includes("404"))).toBe(true);
	pageErrors.length = 0;
});

test("a picture that is pasted in a text is kept and shown", async ({ page, startDev }) => {
	const site = await startDev({ "content/index.md": SOURCE });
	await page.goto(site.url);
	await page.getByText("The porch is dark.").click({ modifiers: ["Alt"] });
	const box = page.getByRole("textbox", { name: "Markdown" });
	await box.fill("");
	await box.evaluate((area) => {
		const files = new DataTransfer();
		files.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>'], "Porch light.svg", { type: "image/svg+xml" }));
		area.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }));
	});
	await expect(box).toHaveValue("![](./images/porch-light.svg)");
	await page.keyboard.type("A lamp");
	await box.press("Control+Enter");
	await expect(page.getByRole("img", { name: "A lamp" })).toBeVisible();
});

test("another computer hears why it cannot change a file", async ({ page, startDev, pageErrors }) => {
	const site = await startDev({ "content/index.md": SOURCE });
	await page.route("**/__pancakemd/text", (route) => route.fulfill({ status: 403 }));
	await page.goto(site.url);
	await page.getByText("The porch is dark.").click({ modifiers: ["Alt"] });
	await expect(page.getByText("Files can only be changed from a browser on the computer that runs")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("button", { name: "Cancel" })).toBeHidden();
	pageErrors.length = 0;
});
