import { expect, test } from "./helpers/fixtures";

test.describe("Crafty Gerät - Verbindung", () => {
  test.beforeEach(async ({ page, bluetoothDevice }) => {
    await bluetoothDevice("CRAFTY");
    await page.goto("/");
  });

  test("sollte Verbindung zu Crafty-Gerät herstellen", async ({ page }) => {
    const connectButton = page.locator('button:has-text("Connect")').first();
    await connectButton.click();

    // Nach erfolgreicher Verbindung sollte zur Crafty-View navigiert werden
    await page.waitForURL(/.*crafty.*/i, { timeout: 5000 });

    // Prüfe ob die Temperatur-Komponente sichtbar ist
    await expect(page.locator("text=/temperature/i").first()).toBeVisible({
      timeout: 5000,
    });
  });

  test("sollte zur Crafty-Ansicht navigieren", async ({ page }) => {
    const connectButton = page.locator('button:has-text("Connect")').first();
    await connectButton.click();

    // Prüfe ob die URL zur Crafty-View wechselt
    await page.waitForURL(/.*crafty.*/i, { timeout: 5000 });
  });

  test("sollte Temperatur anzeigen", async ({ page }) => {
    const connectButton = page.locator('button:has-text("Connect")').first();
    await connectButton.click();

    await page.waitForURL(/.*crafty.*/i, { timeout: 5000 });

    // Die gemockte Temperatur ist 180°C
    await expect(page.locator("text=/180/i").first()).toBeVisible({
      timeout: 5000,
    });
  });
});

test.describe("Crafty Gerät - Steuerung", () => {
  test.beforeEach(async ({ page, bluetoothDevice }) => {
    await bluetoothDevice("CRAFTY");
    await page.goto("/");

    const connectButton = page.locator('button:has-text("Connect")').first();
    await connectButton.click();
    await page.waitForURL(/.*crafty.*/i, { timeout: 10000 });
  });

  test("sollte Heizungssteuerung anzeigen", async ({ page }) => {
    // Crafty zeigt "Crafty" Text und einen Button mit Fire-Icon
    await expect(page.locator("text=/crafty/i").first()).toBeVisible({
      timeout: 5000,
    });
    // Prüfe ob mindestens ein Button sichtbar ist (Heater Control)
    await expect(page.locator("button").first()).toBeVisible({ timeout: 5000 });
  });
});

test.describe("iPhone Crafty service access", () => {
  test.use({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });

  test("connects with name-only filters even when diagnostics and factory-reset lookups hang", async ({
    page,
    bluetoothDevice,
  }) => {
    await bluetoothDevice("CRAFTY");
    await page.goto("/");
    await page.evaluate(() => {
      const bluetooth = navigator.bluetooth;
      const request = bluetooth.requestDevice.bind(bluetooth);
      bluetooth.requestDevice = async (options) => {
        if (options?.filters?.some((filter) => filter.services?.length)) {
          throw new Error("Expected name-only filters on iPhone");
        }
        const device = await request(options);
        const gatt = device.gatt;
        if (gatt) {
          const connect = gatt.connect.bind(gatt);
          gatt.connect = async () => {
            const server = await connect();
            const getService = server.getPrimaryService.bind(server);
            server.getPrimaryService = async (uuid) => {
              if (!options?.optionalServices?.includes(uuid)) {
                throw new DOMException(
                  "Service was not granted",
                  "SecurityError"
                );
              }
              const service = await getService(uuid);
              const getCharacteristic = service.getCharacteristic.bind(service);
              service.getCharacteristic = async (characteristicUuid) => {
                if (
                  ["00000083-", "000001d3-"].some((prefix) =>
                    String(characteristicUuid).startsWith(prefix)
                  )
                ) {
                  return new Promise(() => {});
                }
                const characteristic =
                  await getCharacteristic(characteristicUuid);
                if (String(characteristicUuid).startsWith("00000093-")) {
                  // The mock starts with heater and Boost bits set.
                  characteristic.readValue = async () =>
                    new DataView(new Uint8Array([0x30, 0]).buffer);
                }
                return characteristic;
              };
              return service;
            };
            return server;
          };
        }
        return device;
      };
    });
    await page.locator('button:has-text("Connect")').first().click();
    await expect(
      page.getByTestId("crafty-session").or(page.getByText(/Crafty setup:/))
    ).toBeVisible({ timeout: 11_000 });
    await expect(page.getByText(/Crafty setup:/)).toHaveCount(0);
    await expect(page.locator("text=/180/i").first()).toBeVisible();
    const session = page.getByTestId("crafty-session");
    await expect(session).toContainText("Boost");
    await expect(session).toContainText("since connected");
    await expect(page.locator("svg[role=img] rect title").first()).toHaveText(
      "Boost"
    );
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(
      page.getByText(/Full device diagnostics are unavailable/)
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /factory reset/i })
    ).toHaveCount(0);
  });
});
