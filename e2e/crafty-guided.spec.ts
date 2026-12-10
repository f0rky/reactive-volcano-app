import { expect, test } from "./helpers/fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test("guided demo runs from warm-up to app boost and confirmed auto-off", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  const mode = page.getByTestId("crafty-mode");
  await expect(mode).toHaveText("Standby");
  await page
    .getByRole("combobox", { name: /Session length/i })
    .selectOption("60");
  await page.getByRole("checkbox", { name: /final 30 seconds/ }).check();
  await page.getByRole("button", { name: "Start guided session" }).click();
  await expect(page.getByRole("button", { name: "Boost now" })).toBeEnabled();
  await expect(mode).toHaveText("Normal");
  await page.clock.runFor(31_000);
  await expect(mode).toHaveText("App Boost");
  await expect(page.getByTestId("crafty-session")).toContainText(
    "195 °C target"
  );
  await expect(page.getByTestId("crafty-temperature-backdrop")).toBeAttached();
  await page.clock.runFor(30_000);
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await expect(mode).toHaveText("Standby");

  await page.getByRole("checkbox", { name: /final 30 seconds/ }).uncheck();
  await page.getByRole("button", { name: "Start guided session" }).click();
  await page.getByRole("button", { name: "Boost now" }).click();
  await expect(mode).toHaveText("App Boost");
  await page.getByRole("button", { name: "End session" }).click();
  await expect(mode).toHaveText("Standby");
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
});

test("existing Crafty write and read path can start, boost and stop", async ({
  page,
  bluetoothDevice,
}) => {
  await bluetoothDevice("CRAFTY");
  await page.goto("/");
  await page
    .getByRole("button", { name: /connect/i })
    .first()
    .click();
  const mode = page.getByTestId("crafty-mode");
  await expect(mode).toHaveText("Standby");
  await page.getByRole("button", { name: "Start guided session" }).click();
  await page.getByRole("button", { name: "Boost now" }).click();
  await expect(mode).toHaveText("App Boost");
  await page.getByRole("button", { name: "End session" }).click();
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await expect(mode).toHaveText("Standby");
});
