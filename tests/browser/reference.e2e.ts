import { expect, test } from "../support/test";

test("fields unfold with the keyboard and have a link", async ({ page }) => {
	await page.goto("reference/fields/");
	const more = page.locator("#driver summary").first();
	await expect(page.locator("#driver-host")).toBeHidden();
	await more.focus();
	await page.keyboard.press("Enter");
	await expect(page.locator("#driver-host")).toBeVisible();
	await page.locator("#driver-host a").first().click();
	await expect(page).toHaveURL(/#driver-host$/);
});

test("a link to a folded field opens it", async ({ page }) => {
	await page.goto("reference/fields/#driver-tls-cert");
	await expect(page.locator("#driver-tls-cert")).toBeInViewport();
});

test("samples stand beside the text on a wide screen and below it on a small one", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("lamp-api/lamps/create-lamp/");
	const samples = page.locator(".pc-operation-samples-inner");
	const text = page.locator(".pc-operation-details");
	const wide = [await samples.boundingBox(), await text.boundingBox()] as const;
	expect(wide[0]?.x).toBeGreaterThan((wide[1]?.x ?? 0) + (wide[1]?.width ?? 0));
	await page.locator("#responses").scrollIntoViewIfNeeded();
	await expect(samples).toBeInViewport();
	await page.setViewportSize({ width: 390, height: 800 });
	const small = [await samples.boundingBox(), await text.boundingBox()] as const;
	expect(small[0]?.x).toBe(small[1]?.x);
});

test("the chosen language stays on the next endpoint", async ({ page, browserName }) => {
	await page.goto("lamp-api/lamps/create-lamp/");
	const list = page.getByRole("combobox", { name: "Request: Language" });
	/** By attribute, because Playwright takes blocks with hidden="until-found" for visible in WebKit. */
	const sample = page.locator(".pc-picker .pc-tab:not([hidden]) .pc-pre");
	if (browserName === "firefox") {
		// Firefox opens a list of the system, which is not part of the page.
		await list.selectOption("Python");
	} else {
		await list.focus();
		await page.keyboard.press("Enter");
		await page.getByRole("option", { name: "Python" }).click();
	}
	await expect(sample).toContainText("import requests");
	await page.goto("lamp-api/lamps/get-lamp/");
	await expect(list).toHaveValue("python");
	await expect(sample).toHaveCount(1);
	await expect(sample).toBeVisible();
	await expect(sample).toContainText("import requests");
});

test("the request form sends what was filled in and shows the answer", async ({ page }) => {
	const sent: string[] = [];
	await page.route("https://*.lamps.example.com/**", async (route) => {
		const request = route.request();
		sent.push(`${request.method()} ${request.url()} ${request.headers().authorization}`);
		const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" };
		await route.fulfill({ status: 200, headers, contentType: "application/json", body: '{"html":"<b>x</b>"}' });
	});
	await page.goto("lamp-api/lamps/list-lamps/");
	const form = page.locator(".pc-request-form");
	await page.getByRole("button", { name: "Test request" }).focus();
	await page.keyboard.press("Enter");
	await expect(page.locator(".pc-request-name")).toBeFocused();
	await form.getByRole("textbox", { name: "Authorization" }).fill("abc");
	await form.getByLabel("room").fill("kitchen, hall");
	await form.getByLabel("state").selectOption("on");
	await expect(form.locator(".pc-request-url")).toHaveText("/lamps?room=kitchen&room=hall&state=on");
	await form.getByLabel("limit").press("Enter");
	await expect(form.getByRole("status")).toContainText("200");
	await expect(form.locator(".pc-request-content > pre")).toHaveText('{ "html": "<b>x</b>" }');
	expect(sent).toEqual(["GET https://eu.lamps.example.com/v2/lamps?room=kitchen&room=hall&state=on Bearer abc"]);
	expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toContain("abc");
});

test("the request form explains what is wrong", async ({ page, pageErrors }) => {
	await page.route("https://*.lamps.example.com/**", (route) => route.abort());
	await page.goto("lamp-api/lamps/create-lamp/");
	const form = page.locator(".pc-request-form");
	await page.getByRole("button", { name: "Test request" }).click();
	const body = form.getByLabel("Body");
	await body.fill("{ broken");
	await body.press("Control+Enter");
	await expect(body).toHaveAccessibleDescription("This is not valid JSON");
	await expect(form.getByText("This is not valid JSON")).toBeVisible();
	await expect(body).toBeFocused();
	await expect(body).toHaveAttribute("aria-invalid", "true");
	await body.fill("{}");
	await expect(form.getByText("This is not valid JSON")).toHaveCount(0);
	await form.getByRole("button", { name: "Send" }).click();
	await expect(form.getByRole("status")).toContainText("No answer");
	expect(pageErrors.splice(0).join("\n")).toMatch(/^(console: .*(ERR_FAILED|access control checks|Cross-Origin Request Blocked).*\n?)*$/);
});

test("a key stays for this tab only when the reader asks for it", async ({ page }) => {
	const kept = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
	const open = () => page.getByRole("button", { name: "Test request" }).click();
	const key = page.getByRole("textbox", { name: "Authorization" });
	await page.goto("lamp-api/lamps/list-lamps/");
	await open();
	await key.fill("abc");
	expect(await kept()).not.toContain("abc");
	await page.getByLabel("Keep until I close this tab").check();
	await page.goto("lamp-api/lamps/create-lamp/");
	await open();
	await expect(key).toHaveValue("abc");
	await page.getByLabel("Server").selectOption({ index: 1 });
	await page.getByLabel("Keep until I close this tab").uncheck();
	await page.getByLabel("Server").selectOption({ index: 0 });
	await page.reload();
	await open();
	await expect(key).toHaveValue("abc");
	await page.getByLabel("Keep until I close this tab").uncheck();
	expect(await kept()).not.toContain("abc");
});

test("the request window fits a phone, closes with Escape and gives a curl command", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto("lamp-api/lamps/create-lamp/");
	const button = page.getByRole("button", { name: "Test request" });
	await button.click();
	const send = await page.getByRole("button", { name: "Send" }).boundingBox();
	expect((send?.x ?? 0) + (send?.width ?? 999)).toBeLessThanOrEqual(360);
	await page.getByRole("button", { name: "Copy as curl" }).click();
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText().catch(() => ""))).toMatch(/^curl -X POST 'https:\/\/eu\.lamps\.example\.com\/v2\/lamps' [^]*--data-raw '\{/);
	await page.keyboard.press("Escape");
	await expect(page.locator(".pc-request")).toBeHidden();
	await expect(button).toBeFocused();
});
