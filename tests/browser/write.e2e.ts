import { expect, test } from "../support/dev-site";

const SOURCE = "---\ntitle: Lamps\n---\n\nThe porch is *dark*.\n\n- One\n- Two\n\n<Probe />\n";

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

	await page.getByText("Made by code alone").click();
	await expect(page.getByText("is not in the file of the page")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(page.getByText("Click a text to change it")).toBeHidden();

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
