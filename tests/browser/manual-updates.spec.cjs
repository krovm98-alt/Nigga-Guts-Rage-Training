const { test, expect } = require("@playwright/test");
test("manual update control is always visible without modifying workout journal", async ({page}) => {
  await page.goto("index.html");
  await page.evaluate(() => localStorage.setItem("ddx_update_test","keep-my-data"));
  await expect(page.getByRole("button",{name:"ПРОВЕРИТЬ ОБНОВЛЕНИЯ"})).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ddx_update_test"))).toBe("keep-my-data");
});