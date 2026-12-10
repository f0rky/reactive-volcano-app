import { expect, test } from "./helpers/fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("runs the Crafty demo without Bluetooth and keeps device history separate", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  await expect(page.getByRole("button", { name: "Exit demo" })).toBeVisible();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Standby");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Normal");
  await page.getByText("Demo scenarios", { exact: true }).click();
  await page.getByRole("button", { name: "Boost", exact: true }).click();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Boost");
  await expect(page.getByTestId("crafty-auto-off")).not.toHaveText("—");
  await expect(page.getByTestId("crafty-temperature-backdrop")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Temperature curve" })
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Superboost", exact: true }).click();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Superboost");
  await page.getByRole("button", { name: "Charging", exact: true }).click();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Standby");
  await expect(
    page.getByRole("img", { name: /battery:.*charging/i })
  ).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Plugged in", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: /diagnostic log/i })
  ).toHaveValue(/"simulated": true/);
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByText(/185\s*°C/).first()).toBeVisible();
  await page.getByRole("button", { name: "Exit demo" }).click();
  await expect(
    page.getByRole("button", { name: "Try Crafty+ demo" })
  ).toBeVisible();
  const stored = await page.evaluate(async () => {
    const request = indexedDB.open("VolcanoWorkflowDB", 3);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const history = database
      .transaction("keyValueStore")
      .objectStore("keyValueStore")
      .get("sessionHistory");
    return new Promise((resolve, reject) => {
      history.onsuccess = () => {
        database.close();
        resolve(history.result ?? null);
      };
      history.onerror = () => reject(history.error);
    });
  });
  expect(stored).toBeNull();
});
