import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const host = "http://localhost:4174";
const editor = (page) => page.frameLocator("#editor");
async function ready(page, mode = "") {
  await page.clock.setFixedTime(new Date("2026-12-14T17:00:00Z"));
  await page.goto(`${host}/?mode=${mode}`);
  await expect(editor(page).getByRole("status")).toContainText(
    "Choose a new reporting month",
  );
}
async function fill(page) {
  const frame = editor(page);
  await frame.getByLabel("Reporting month", { exact: true }).fill("2026-10");
  await frame
    .getByLabel("New Jersey — reporting month", { exact: true })
    .fill("23.19");
  await frame
    .getByLabel("United States — reporting month", { exact: true })
    .fill("18.29");
  await frame
    .getByLabel("New Jersey — same month last year", { exact: true })
    .fill("21.13");
  await frame
    .getByLabel("United States — same month last year", { exact: true })
    .fill("17.83");
  await frame.getByLabel("EIA release date").fill("2026-11-30");
  await frame.getByLabel("Date you checked the source").fill("2026-12-14");
  await frame.getByRole("checkbox").check();
}
test("CMS entry saves a host-valid draft, opens Boardwalk and leaves the public value unchanged", async ({
  page,
}) => {
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await ready(page);
  const frame = editor(page);
  await expect(frame.getByText(/Currently published/)).toBeVisible();
  await fill(page);
  await frame.getByRole("button", { name: "Preview update" }).click();
  await expect(
    frame.getByRole("heading", { name: "Update preview" }),
  ).toBeFocused();
  await expect(frame.getByRole("table")).toContainText("October 2025");
  await expect(frame.getByRole("table")).toContainText("23.19");
  await frame.getByRole("button", { name: "Continue to publish" }).click();
  await expect(page.locator("#host-status")).toContainText(
    "Boardwalk draft dialog opened",
  );
  await expect(frame.getByRole("status")).toContainText(
    "public figure has not changed",
  );
  const state = await page.evaluate(() => ({ saved, publishedData, calls }));
  expect(state.saved.value).toBe(23.19);
  expect(state.saved.period.start).toBe("2026-10-01");
  expect(state.publishedData.period.start).toBe("2026-09-01");
  const write = state.calls.find((c) => c.method === "datasets.saveDraft");
  expect(write.params.baseVersion).toBe(7);
  expect(Object.keys(write.params).sort()).toEqual([
    "baseVersion",
    "data",
    "key",
  ]);
  expect(
    state.calls.filter((c) => c.method === "datasets.saveDraft"),
  ).toHaveLength(1);
  expect(
    requests.every((url) =>
      [host, "http://localhost:4175"].includes(new URL(url).origin),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Simulate CMS publication" }).click();
  await expect(page.locator("#published")).toContainText(
    "October 2026, NJ 23.19",
  );
  await frame
    .getByRole("button", { name: "Discard entries and reload approved data" })
    .click();
  await expect(
    frame.getByLabel("Reporting month", { exact: true }),
  ).toHaveValue("2026-10");
  await expect(frame.getByRole("status")).toContainText(
    "Choose a new reporting month",
  );
});
test("invalid input keeps entries and a reporting-month change clears stale comparisons", async ({
  page,
}) => {
  await ready(page);
  const frame = editor(page);
  await fill(page);
  await frame
    .getByLabel("United States — same month last year", { exact: true })
    .fill("");
  await frame.getByRole("checkbox").check();
  await frame.getByRole("button", { name: "Preview update" }).click();
  await expect(frame.getByRole("status")).toContainText(
    "prior-year U.S. price",
  );
  await expect(frame.getByRole("status")).toBeFocused();
  await expect(
    frame.getByLabel("New Jersey — reporting month", { exact: true }),
  ).toHaveValue("23.19");
  await expect(
    frame.getByRole("button", { name: "Continue to publish" }),
  ).toBeDisabled();
  await frame.getByLabel("Reporting month", { exact: true }).fill("2026-11");
  for (const label of [
    "New Jersey — reporting month",
    "United States — reporting month",
    "New Jersey — same month last year",
    "United States — same month last year",
    "EIA release date",
  ])
    await expect(frame.getByLabel(label, { exact: true })).toHaveValue("");
  expect(
    await page.evaluate(() =>
      calls.some((c) => c.method === "datasets.saveDraft"),
    ),
  ).toBe(false);
});
test("read-only staff see approved values without editing or draft controls", async ({
  page,
}) => {
  await page.goto(`${host}/?mode=viewer`);
  const frame = editor(page);
  await expect(frame.getByRole("status")).toContainText("permission to edit");
  await expect(
    frame.getByLabel("Reporting month", { exact: true }),
  ).toBeDisabled();
  await expect(
    frame.getByRole("button", { name: "Continue to publish" }),
  ).toBeHidden();
  await expect(
    frame.getByRole("button", { name: "Open saved draft in Boardwalk" }),
  ).toBeHidden();
});
for (const mode of ["draft", "empty"])
  test(`${mode} state opens no editable or invented baseline`, async ({
    page,
  }) => {
    await page.goto(`${host}/?mode=${mode}`);
    const frame = editor(page);
    await expect(frame.getByRole("status")).toContainText(
      mode === "draft"
        ? "draft or review is in progress"
        : "connect and approve",
    );
    await expect(
      frame.getByLabel("Reporting month", { exact: true }),
    ).toBeDisabled();
    if (mode === "empty")
      await expect(
        frame.getByLabel("New Jersey — reporting month", { exact: true }),
      ).toHaveValue("");
    expect(
      await page.evaluate(() =>
        calls.some((c) => c.method === "datasets.saveDraft"),
      ),
    ).toBe(false);
  });
test("concurrent save conflicts preserve input and require an explicit CMS check", async ({
  page,
}) => {
  await ready(page, "conflict");
  const frame = editor(page);
  await fill(page);
  await frame.getByRole("button", { name: "Preview update" }).click();
  await frame.getByRole("button", { name: "Continue to publish" }).click();
  await expect(frame.getByRole("status")).toContainText(
    "Someone changed this dataset",
  );
  await expect(frame.getByRole("status")).not.toContainText(
    "Private diagnostic",
  );
  await expect(
    frame.getByLabel("New Jersey — reporting month", { exact: true }),
  ).toHaveValue("23.19");
  await expect(
    frame.getByRole("button", { name: "Continue to publish" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => calls.filter((c) => c.method === "datasets.saveDraft").length,
    ),
  ).toBe(1);
});
test("a dataset event keeps unsaved input and prevents an overwrite", async ({
  page,
}) => {
  await ready(page);
  await fill(page);
  await page
    .getByRole("button", { name: "Simulate another editor saving" })
    .click();
  const frame = editor(page);
  await expect(frame.getByRole("status")).toContainText("dataset changed");
  await expect(
    frame.getByLabel("New Jersey — reporting month", { exact: true }),
  ).toHaveValue("23.19");
  await expect(
    frame.getByRole("button", { name: "Continue to publish" }),
  ).toBeDisabled();
});
test("a saved draft can reopen its CMS dialog without saving twice", async ({
  page,
}) => {
  await ready(page, "open-fails");
  const frame = editor(page);
  await fill(page);
  await frame.getByRole("button", { name: "Preview update" }).click();
  await frame.getByRole("button", { name: "Continue to publish" }).click();
  await expect(frame.getByRole("status")).toContainText("Draft saved, but");
  await frame
    .getByRole("button", { name: "Open saved draft in Boardwalk" })
    .click();
  await expect(frame.getByRole("status")).toContainText("did not confirm");
  expect(
    await page.evaluate(
      () => calls.filter((c) => c.method === "datasets.saveDraft").length,
    ),
  ).toBe(1);
});
test("an unconfirmed save preserves entries and is never retried automatically", async ({
  page,
}) => {
  await ready(page, "timeout");
  const frame = editor(page);
  await fill(page);
  await frame.getByRole("button", { name: "Preview update" }).click();
  await frame.getByRole("button", { name: "Continue to publish" }).click();
  await expect(frame.getByRole("status")).toContainText("did not confirm", {
    timeout: 12000,
  });
  await expect(
    frame.getByLabel("New Jersey — reporting month", { exact: true }),
  ).toHaveValue("23.19");
  await expect(
    frame.getByRole("button", { name: "Continue to publish" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => calls.filter((c) => c.method === "datasets.saveDraft").length,
    ),
  ).toBe(1);
});
test("wrong nonce connects nothing and an editor reload closes the fixture port", async ({
  page,
}) => {
  await page.goto(`${host}/?mode=wrong-nonce`);
  await expect(editor(page).getByRole("status")).toContainText(
    "could not connect",
    { timeout: 8000 },
  );
  expect(await page.evaluate(() => calls.length)).toBe(0);
  await ready(page);
  await page
    .frames()
    .find((f) => f.url().startsWith("http://localhost:4175"))
    .evaluate(() => location.reload());
  await expect(page.locator("#host-status")).toHaveText(
    "This screen closed. Open it again.",
  );
  await expect(page.locator("#editor")).toHaveCount(0);
});
test("keyboard focus, narrow layout, reduced motion and accessibility in the sealed frame", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await fill(page);
  const frame = editor(page);
  await frame.getByRole("button", { name: "Preview update" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    frame.getByRole("heading", { name: "Update preview" }),
  ).toBeFocused();
  const inner = page
    .frames()
    .find((f) => f.url().startsWith("http://localhost:4175"));
  expect(
    await inner.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
