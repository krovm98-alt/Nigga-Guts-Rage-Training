const { test, expect } = require("@playwright/test");
test("manual app update button is always available without clearing workout journal", async ({page}) => {
  await page.goto("index.html");
  await page.evaluate(() => localStorage.setItem("ddx_update_test","keep-my-data"));
  const button = page.getByRole("button",{name:"ПРОВЕРИТЬ ОБНОВЛЕНИЯ"});
  await expect(button).toBeVisible();
  await button.click();
  const status = page.locator('[role="status"]').filter({hasText: /Проверяю GitHub Pages|последняя доступная версия|Новая версия загружается|Не удалось проверить обновление|Доступна новая версия/});
  await expect(status.first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ddx_update_test"))).toBe("keep-my-data");
});