import { expect, test } from "../support/test";

const ROUTE = "/blocks/keys-and-commands/";

test("an answer is sent at once, and a message after it", async ({ page }) => {
	const sent: string[] = [];
	await page.route("**/feedback", (route) => {
		sent.push(route.request().postData() ?? "");
		return route.fulfill({ status: 200 });
	});
	await page.goto(ROUTE);
	const yes = page.getByRole("button", { name: "Yes", exact: true });
	const message = page.getByLabel("Is there something you want to add?");
	await expect(message).toBeHidden();
	expect(sent).toEqual([]);

	await yes.press("Enter");
	await expect(page.getByRole("status").filter({ hasText: "Thank you" })).toBeVisible();
	await expect(yes).toHaveAttribute("aria-pressed", "true");
	const fields = () => sent.map((body) => Object.fromEntries(new URLSearchParams(body)));
	const answer = { page: ROUTE, helpful: "yes" };
	expect(fields()).toEqual([answer]);

	await page.getByRole("button", { name: "Send", exact: true }).click();
	await expect(page.getByRole("status").filter({ hasText: "Write something first." })).toBeVisible();
	await expect(message).toBeFocused();
	expect(sent).toHaveLength(1);

	await message.fill("More examples & pictures");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await expect(message).toBeHidden();
	expect(fields()).toEqual([answer, { ...answer, message: "More examples & pictures" }]);
	expect(new URL(page.url()).pathname).toBe(ROUTE);
});

test("a failed answer can be given again", async ({ page, pageErrors }) => {
	await page.route("**/feedback", (route) => route.fulfill({ status: 500 }));
	await page.goto(ROUTE);
	const no = page.getByRole("button", { name: "No", exact: true });
	await no.click();
	await expect(page.getByText("Your answer could not be sent.")).toBeVisible();
	await expect(no).toHaveAttribute("aria-pressed", "false");
	pageErrors.length = 0;
	await page.unroute("**/feedback");
	await page.route("**/feedback", (route) => route.fulfill({ status: 204 }));
	await no.click();
	await expect(page.getByText("Thank you")).toBeVisible();
});

test.describe("without scripts", () => {
	test.use({ javaScriptEnabled: false });

	test("the answer is a normal form", async ({ page }) => {
		let body = "";
		await page.route("**/feedback", (route) => {
			body = route.request().postData() ?? "";
			return route.fulfill({ status: 200, contentType: "text/html", body: "Received" });
		});
		await page.goto(ROUTE);
		await page.getByRole("button", { name: "No", exact: true }).click();
		await expect(page.getByText("Received")).toBeVisible();
		expect(body).toContain("helpful=no");
	});
});
