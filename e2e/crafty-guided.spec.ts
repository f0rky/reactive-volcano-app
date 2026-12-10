import { expect, test } from "./helpers/fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test("one Go action starts warm-up, with Boost and verified auto-off", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  const go = page.getByRole("button", { name: "Go", exact: true });
  const boost = page.getByRole("button", { name: "Boost temperature" });
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  const mode = page.getByTestId("crafty-mode");
  const timer = page.getByTestId("crafty-auto-off");
  await expect(mode).toHaveText("Standby");
  await expect(go).toBeEnabled();
  await expect(boost).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: /Session length/i })
  ).toHaveCount(0);
  await go.click();
  await expect(stop).toBeEnabled();
  await expect(boost).toBeEnabled();
  await expect(mode).toHaveText("Normal");
  await expect(timer).toHaveText("—");
  await page.clock.runFor(11_000);
  await expect(timer).not.toHaveText("—");
  await boost.click();
  await expect(mode).toHaveText("App Boost");
  await expect(page.getByTestId("crafty-session")).toContainText(
    "195 °C target"
  );
  await expect(page.getByTestId("crafty-temperature-backdrop")).toBeAttached();
  await page.clock.runFor(61_000);
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await expect(mode).toHaveText("Standby");
  await expect(go).toBeEnabled();

  await go.click();
  await boost.click();
  await expect(mode).toHaveText("App Boost");
  await stop.click();
  await expect(mode).toHaveText("Standby");
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();

  // A demo scenario can behave like switching on the physical heater.
  await page.getByText("Demo scenarios", { exact: true }).click();
  await page
    .getByRole("button", { name: "At temperature", exact: true })
    .click();
  await expect(stop).toBeEnabled();
  await expect(boost).toBeDisabled();
  await expect(
    page.getByText("To use App Boost, stop here and tap Go.")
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
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Boost temperature" }).click();
  await expect(mode).toHaveText("App Boost");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await expect(mode).toHaveText("Standby");
});

test("a five-minute demo session automatically boosts at 0:30 and ends at 0:00", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  const slider = page
    .getByRole("slider", { name: "Automatic Shutdown Time" })
    .and(page.locator("[aria-valuenow]"));
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "300");
  await page.clock.runFor(2000);
  await page.getByRole("link", { name: "Control" }).click();
  const autoBoost = page.getByRole("switch", {
    name: "Auto Boost · last 0:30",
  });
  await expect(autoBoost).not.toBeChecked();
  await autoBoost.press("Space");
  await expect(autoBoost).toBeChecked();
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(
    page.getByText(/Auto Boost is on for the last 0:30/)
  ).toBeVisible();
  const mode = page.getByTestId("crafty-mode");
  const timer = page.getByTestId("crafty-auto-off");
  await page.clock.runFor(270_000);
  await expect(mode).toHaveText("Normal");
  await page.clock.runFor(9000);
  await expect(mode).toHaveText("App Boost");
  await expect(timer).toHaveText(/0:[23]\d/);
  await expect(page.getByTestId("crafty-session")).toContainText(
    "195 °C target"
  );
  await page.clock.runFor(32_000);
  await expect(mode).toHaveText("Standby");
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
});

test("mobile Settings holds temperatures and a two-minute Auto Boost for a five-minute session", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  const base = page.getByRole("button", {
    name: "Increase temperature",
    exact: true,
  });
  const boost = page.getByRole("button", {
    name: "Increase Boost offset",
    exact: true,
  });
  await expect(base).toHaveCount(0);
  await expect(boost).toHaveCount(0);
  await page.getByRole("link", { name: "Settings" }).click();
  await base.click();
  await boost.click();
  await expect(page.getByText("Boost target: 197 °C")).toBeVisible();
  const boostDuration = page
    .getByRole("slider", { name: "Auto Boost duration" })
    .and(page.locator("[aria-valuenow]"));
  await boostDuration.press("End");
  await expect(boostDuration).toHaveAttribute("aria-valuenow", "120");
  await expect(
    page.getByText(
      "Set Automatic Shutdown Time longer than the Boost duration to enable Auto Boost in Control."
    )
  ).toBeVisible();
  const shutdown = page
    .getByRole("slider", { name: "Automatic Shutdown Time" })
    .and(page.locator("[aria-valuenow]"));
  await shutdown.press("End");
  await expect(shutdown).toHaveAttribute("aria-valuenow", "300");
  await page.clock.runFor(2000);
  await page.getByRole("link", { name: "Control" }).click();
  const enable = page.getByRole("switch", { name: "Auto Boost · last 2:00" });
  await enable.press("Space");
  await expect(enable).toBeChecked();
  await page.getByRole("button", { name: "Go", exact: true }).click();
  const timer = page.getByTestId("crafty-auto-off");
  const mode = page.getByTestId("crafty-mode");
  await expect(
    page.getByText(/Auto Boost is on for the last 2:00/)
  ).toBeVisible();
  await page.clock.runFor(180_000);
  await expect(mode).toHaveText("Normal");
  await page.clock.runFor(9000);
  await expect(mode).toHaveText("App Boost");
  await expect(timer).toHaveText(/2:00|1:5[0-9]/);
  await expect(page.getByTestId("crafty-session")).toContainText(
    "197 °C target"
  );
  await page.clock.runFor(122_000);
  await expect(mode).toHaveText("Standby");
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
});
