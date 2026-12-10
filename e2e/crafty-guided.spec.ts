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
  const trace = page.getByTestId("crafty-temperature-backdrop");
  await expect(trace).toHaveCount(1);
  await expect(trace.locator("circle")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Temperature curve" })
  ).toHaveCount(0);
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
  const slider = page.getByRole("slider", { name: "Automatic Shutdown Time" });
  await slider.press("End");
  await expect(slider).toHaveValue("300");
  await page.clock.runFor(2000);
  await page.getByRole("link", { name: "Control" }).click();
  const autoBoost = page.getByRole("switch", {
    name: "Auto Boost · last 0:30",
  });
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
  const boostDuration = page.getByRole("slider", {
    name: "Auto Boost duration",
  });
  await boostDuration.press("End");
  await expect(boostDuration).toHaveValue("120");
  await expect(
    page.getByText(
      "Set Automatic Shutdown Time longer than the Boost duration to enable Auto Boost in Control."
    )
  ).toBeVisible();
  const shutdown = page.getByRole("slider", {
    name: "Automatic Shutdown Time",
  });
  await shutdown.press("End");
  await expect(shutdown).toHaveValue("300");
  await page.clock.runFor(2000);
  await page.getByRole("link", { name: "Control" }).click();
  const enable = page.getByRole("switch", { name: "Auto Boost · last 2:00" });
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

test("a touch drag previews the range without writing to the Crafty until release", async ({
  page,
  context,
  browserName,
  bluetoothDevice,
}) => {
  test.skip(
    browserName !== "chromium",
    "Uses the browser touch input protocol"
  );
  await bluetoothDevice("CRAFTY");
  await page.clock.install();
  const writes: string[] = [];
  page.on("console", (message) => {
    const line = message.text();
    if (line.includes("writeValue: 00000021-")) writes.push(line);
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /connect/i })
    .first()
    .click();
  await page.getByRole("link", { name: "Settings" }).click();
  const slider = page.getByRole("slider", { name: "Base temperature" });
  await expect(slider).toBeEnabled();
  const starting = Number(await slider.inputValue());
  const previewBefore = await page
    .getByText("Boost target:", { exact: false })
    .textContent();
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error("Missing slider");
  expect(box.height).toBeGreaterThanOrEqual(44);
  const [min, max] = await slider.evaluate((el: HTMLInputElement) => [
    +el.min,
    +el.max,
  ]);
  const y = box.y + box.height / 2;
  const xFor = (temperature: number) =>
    box.x + 12 + ((box.width - 24) * (temperature - min)) / (max - min);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: xFor(starting), y }],
  });
  for (const temperature of [starting - 10, starting - 20, starting - 30]) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: xFor(temperature), y }],
    });
    // Pausing mid-drag must not flush the Bluetooth debounce or reset the thumb.
    await page.clock.runFor(700);
    await expect(slider).toHaveValue(String(temperature));
    await expect(slider).toHaveAttribute("aria-valuetext", `${temperature} °C`);
    expect(writes).toHaveLength(0);
  }
  expect(
    await page.getByText("Boost target:", { exact: false }).textContent()
  ).toBe(previewBefore);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.clock.runFor(2000);
  await expect.poll(() => writes.length).toBe(1);
  await expect(slider).toHaveValue(String(starting - 30));
});

test("the Boost slider cannot drag beyond the available temperature range", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  const base = page.getByRole("slider", { name: "Base temperature" });
  const boost = page.getByRole("slider", { name: "Boost offset" });
  await base.press("End");
  await expect(base).toHaveValue("210");
  await expect(boost).toBeDisabled();
  await base.press("ArrowLeft");
  await expect(boost).toBeEnabled();
  await expect(boost).toHaveAttribute("max", "1");
  await boost.press("End");
  await expect(page.getByText("Boost target: 210 °C")).toBeVisible();
});

test("a touch tap commits the base temperature and updates the Boost target", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).tap();
  await page.getByRole("link", { name: "Settings" }).tap();
  const slider = page.getByRole("slider", { name: "Base temperature" });
  const original = await slider.inputValue();
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error("Missing slider");
  await page.touchscreen.tap(box.x + box.width * 0.62, box.y + box.height / 2);
  await expect(slider).not.toHaveValue(original);
  const saved = Number(await slider.inputValue());
  await expect(page.getByText(`Boost target: ${saved + 10} °C`)).toBeVisible();
  await page.getByRole("link", { name: "Control" }).tap();
  await page.getByRole("link", { name: "Settings" }).tap();
  await expect(slider).toHaveValue(String(saved));
});

test("adjusts temperatures during a live Demo and saves shutdown changes after Stop", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  const go = page.getByRole("button", { name: "Go", exact: true });
  await go.click();
  await page.clock.runFor(14_000);
  await page.getByRole("link", { name: "Settings" }).click();
  const base = page.getByRole("slider", { name: "Base temperature" });
  const offset = page.getByRole("slider", { name: "Boost offset" });
  const shutdown = page.getByRole("slider", {
    name: "Automatic Shutdown Time",
  });
  await expect(base).toBeEnabled();
  await expect(offset).toBeEnabled();
  await expect(shutdown).toBeEnabled();
  await expect(
    page.getByRole("slider", { name: "Auto Boost duration" })
  ).toBeEnabled();
  await base.press("ArrowRight");
  await offset.press("ArrowRight");
  await expect(page.getByText("Boost target: 197 °C")).toBeVisible();
  await shutdown.press("End");
  await expect(shutdown).toHaveValue("300");
  await page.clock.runFor(1000);
  await page.getByRole("link", { name: "Control" }).click();
  await expect(page.getByTestId("crafty-auto-off")).toHaveText(/^0:/);
  await expect(page.getByTestId("crafty-session")).toContainText(
    "186 °C target"
  );
  await page.getByRole("button", { name: "Boost temperature" }).click();
  await expect(page.getByTestId("crafty-session")).toContainText(
    "197 °C target"
  );
  await page.getByRole("link", { name: "Settings" }).click();
  await base.press("ArrowRight");
  await offset.press("ArrowRight");
  await expect(page.getByText("Boost target: 199 °C")).toBeVisible();
  await page.clock.runFor(1000);
  await page.getByRole("link", { name: "Control" }).click();
  await expect(page.getByTestId("crafty-session")).toContainText(
    "199 °C target"
  );
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await page.clock.runFor(2000);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(base).toHaveValue("187");
  await expect(offset).toHaveValue("12");
  await expect(shutdown).toHaveValue("300");
});

test("only writes the new device shutdown setting once the heater is off", async ({
  page,
  bluetoothDevice,
}) => {
  await bluetoothDevice("CRAFTY");
  await page.clock.install();
  const writes: string[] = [];
  page.on("console", (message) => {
    const match = message.text().match(/writeValue: 000000([a-f0-9]{2})-/);
    if (match) writes.push(match[1]);
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /connect/i })
    .first()
    .click();
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page.getByTestId("crafty-mode")).toHaveText("Normal");
  await page.clock.runFor(1500);
  await page.getByRole("link", { name: "Settings" }).click();
  await page
    .getByRole("slider", { name: "Base temperature" })
    .press("ArrowRight");
  const shutdown = page.getByRole("slider", {
    name: "Automatic Shutdown Time",
  });
  await shutdown.press("End");
  await expect(shutdown).toHaveValue("300");
  await page.clock.runFor(2000);
  await expect.poll(() => writes.includes("21")).toBe(true);
  expect(writes).not.toContain("61");
  await page.getByRole("link", { name: "Control" }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(
    page.getByText("Session ended. Heater off confirmed.")
  ).toBeVisible();
  await page.clock.runFor(2000);
  await expect.poll(() => writes.includes("61")).toBe(true);
  expect(writes.indexOf("91")).toBeLessThan(writes.indexOf("61"));
  expect(writes.filter((uuid) => uuid === "81")).toHaveLength(1);
});

test("turning Auto Boost off keeps the Demo at its base target", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  const switchControl = page.getByRole("switch", {
    name: "Auto Boost · last 0:30",
  });
  await expect(switchControl).toBeChecked();
  await switchControl.press("Space");
  await expect(switchControl).not.toBeChecked();
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.clock.runFor(45_000);
  await expect(page.getByTestId("crafty-mode")).toHaveText("Normal");
  await expect(page.getByTestId("crafty-session")).toContainText(
    "185 °C target"
  );
  await expect(page.getByTestId("crafty-auto-off")).toHaveText(/0:[12][0-9]/);
  await page.clock.runFor(30_000);
  await expect(page.getByTestId("crafty-mode")).toHaveText("Standby");
  await expect(switchControl).not.toBeChecked();
});

test("Auto Boost opt-out is remembered for the device and isolated from Demo", async ({
  page,
  bluetoothDevice,
}) => {
  await bluetoothDevice("CRAFTY");
  const connect = () =>
    page
      .getByRole("button", { name: /connect/i })
      .first()
      .click();
  const switchControl = page.getByRole("switch", { name: /Auto Boost · last/ });
  await page.goto("/");
  await connect();
  await expect(switchControl).toBeChecked();
  await switchControl.press("Space");
  await expect(switchControl).not.toBeChecked();
  await page.goto("/");
  await page.getByRole("button", { name: "Try Crafty+ demo" }).click();
  await expect(switchControl).toBeChecked();
  await page.getByRole("button", { name: "Exit demo" }).click();
  await connect();
  await expect(switchControl).not.toBeChecked();
});
