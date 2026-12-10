import { type Component, Show } from "solid-js";
import { AnalysisSection } from "../components/AnalysisSection";
import { AppSettingsSection } from "../components/AppSettingsSection";
import { BatteryDiagnostics } from "../components/crafty/BatteryDiagnostics";
import { PageTitle } from "../components/DeviceShell";
import { FactoryReset } from "../components/FactoryReset";
import { MapPin, TriangleAlert } from "../components/icons";
import { SettingRange } from "../components/SettingRange";
import {
  InfoRow,
  SettingRow,
  SettingSwitch,
  SettingsSection,
} from "../components/Settings";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import {
  DEFAULT_AUTO_BOOST_SECONDS,
  MAX_AUTO_BOOST_SECONDS,
} from "../devices/crafty/guidedSession";
import { Limits } from "../devices/crafty/protocol";
import { m } from "../paraglide/messages";
import { useCrafty } from "../provider/CraftyProvider";
import { formatDuration } from "../utils/heatProgress";

export const CraftySettingsView: Component = () => {
  const {
    state,
    actions,
    guided,
    derived,
    firmwareVersion,
    isOldFirmware,
    canRunDiagnostics,
    canFactoryReset,
    isCraftyPlus,
  } = useCrafty();

  const busy = () =>
    !state.loaded ||
    guided.view().mode === "starting" ||
    guided.view().mode === "boosting" ||
    guided.view().mode === "stopping";
  const plannedShutdown = () => guided.nextAutoOff() ?? state.autoOffCountdown;
  const base = () => guided.view().base ?? state.targetTemp;
  const boostMax = () =>
    Math.max(
      Limits.MIN_BOOST,
      Math.min(Limits.MAX_BOOST, Limits.MAX_TEMP - base())
    );
  const boostOffset = () =>
    Math.min(guided.view().offset ?? state.boostTemp, boostMax());
  const boostTarget = () => base() + boostOffset();

  return (
    <>
      <PageTitle>{m.settings_title()}</PageTitle>

      <Show when={isOldFirmware}>
        <Alert variant="accent">
          <TriangleAlert />
          <AlertDescription>{m.crafty_oldDetected()}</AlertDescription>
        </Alert>
      </Show>

      <SettingsSection title={m.crafty_sessionSettings()}>
        <SettingRange
          label={m.crafty_baseTemperature()}
          formatValue={(value) => `${value} °C`}
          value={base()}
          min={Limits.MIN_TEMP}
          max={Limits.MAX_TEMP}
          step={1}
          disabled={busy()}
          fineTuning={{
            decreaseLabel: m.temperature_decrease(),
            increaseLabel: m.temperature_increase(),
          }}
          onCommit={actions.setTargetTemp}
        />
        <SettingRange
          label={m.temperature_boostOffset()}
          formatValue={(value) => `+${value} °C`}
          value={boostOffset()}
          min={Limits.MIN_BOOST}
          max={boostMax()}
          step={1}
          disabled={busy()}
          fineTuning={{
            decreaseLabel: m.temperature_decreaseOffset({
              name: m.temperature_boostOffset(),
            }),
            increaseLabel: m.temperature_increaseOffset({
              name: m.temperature_boostOffset(),
            }),
          }}
          onCommit={actions.setBoostTemp}
        />
        <Show when={state.loaded}>
          <p class="px-4 py-2 text-muted-foreground text-xs">
            {m.crafty_boostTargetSetting({ temperature: boostTarget() })}
          </p>
        </Show>
        {/* Auto shutdown - only on Crafty+ */}
        <Show when={!isOldFirmware && plannedShutdown() !== null}>
          <div>
            <SettingRange
              label={m.settings_autoShutdownTime()}
              formatValue={formatDuration}
              value={plannedShutdown() ?? Limits.MIN_AUTO_OFF}
              min={Limits.MIN_AUTO_OFF}
              max={Limits.MAX_AUTO_OFF}
              step={30}
              disabled={!state.loaded || guided.view().mode === "stopping"}
              onCommit={actions.setAutoOffCountdown}
            />
            <Show when={guided.view().mode || derived.isHeaterActive()}>
              <p class="px-4 pb-4 text-muted-foreground text-xs">
                {guided.view().mode
                  ? m.crafty_liveAutoOffHelp()
                  : m.crafty_nextAutoOffHelp()}
              </p>
            </Show>
          </div>
        </Show>
        <Show when={guided.supported}>
          <div>
            <SettingRange
              label={m.crafty_autoBoostDuration()}
              formatValue={formatDuration}
              value={guided.autoBoostSeconds()}
              min={DEFAULT_AUTO_BOOST_SECONDS}
              max={MAX_AUTO_BOOST_SECONDS}
              step={DEFAULT_AUTO_BOOST_SECONDS}
              disabled={!state.loaded}
              onCommit={guided.setAutoBoostWindow}
            />
            <p class="px-4 pb-4 text-muted-foreground text-xs">
              <Show
                when={
                  !guided.view().mode &&
                  plannedShutdown() !== null &&
                  (plannedShutdown() ?? 0) <= guided.autoBoostSeconds()
                }
                fallback={m.crafty_autoBoostDurationHelp()}
              >
                {m.crafty_autoBoostDurationTooLong()}
              </Show>
            </p>
          </div>
        </Show>
      </SettingsSection>

      <SettingsSection title={m.settings_sectionDevice()}>
        <SettingRange
          label={m.settings_deviceBrightness()}
          formatValue={(value) => `${value}%`}
          value={state.ledBrightness}
          min={Limits.MIN_BRIGHTNESS}
          max={Limits.MAX_BRIGHTNESS}
          step={10}
          disabled={!state.loaded}
          onCommit={actions.setLedBrightness}
        />
      </SettingsSection>

      <SettingsSection title={m.settings_sectionBehavior()}>
        <SettingSwitch
          label={m.settings_vibration()}
          description={m.settings_enableVibration()}
          checked={derived.isVibrationOn()}
          onChange={actions.setVibration}
        />
        <SettingSwitch
          label={m.settings_chargeIndicatorLamp()}
          description={m.settings_enableChargeLed()}
          checked={derived.isChargeLedOn()}
          onChange={actions.setChargeLed}
        />
        {/* Permanent Bluetooth - not on old firmware */}
        <Show when={!isOldFirmware}>
          <SettingSwitch
            label={m.settings_permanentBluetooth()}
            description={m.settings_keepBluetoothAlwaysOn()}
            checked={derived.isPermanentBluetooth()}
            onChange={actions.setPermanentBluetooth}
          />
        </Show>
      </SettingsSection>

      <Show when={!isOldFirmware}>
        <BatteryDiagnostics />
      </Show>

      <AppSettingsSection />

      <SettingsSection title={m.device_info()}>
        <InfoRow label={m.device_battery()}>{state.batteryLevel} %</InfoRow>
        <InfoRow label={m.crafty_usageTime()}>
          {state.useHours} h{!isOldFirmware && ` ${state.useMinutes ?? 0} min`}
        </InfoRow>
        <Show when={!isOldFirmware}>
          <InfoRow label={m.crafty_autoOffRemaining()}>
            {formatDuration(state.autoOffRemaining ?? 0)}
          </InfoRow>
        </Show>
        <InfoRow label={m.device_firmware()}>{firmwareVersion}</InfoRow>
        <Show when={!isOldFirmware}>
          <InfoRow label={m.crafty_bleFirmware()}>
            {state.bleFirmwareVersion ?? "-"}
          </InfoRow>
        </Show>
        <InfoRow label={m.crafty_statusRegister2()}>
          {state.statusRegister2}
        </InfoRow>
        {/* System status - only on Crafty+ */}
        <Show when={!isOldFirmware}>
          <InfoRow label={m.crafty_systemStatus()}>
            {state.systemStatus ?? "-"}
          </InfoRow>
          <InfoRow label={m.crafty_batteryStatus({ number: 1 })}>
            {state.akkuStatus ?? "-"}
          </InfoRow>
          <InfoRow label={m.crafty_batteryStatus({ number: 2 })}>
            {state.akkuStatus2 ?? "-"}
          </InfoRow>
        </Show>
      </SettingsSection>

      {/* Analysis and factory reset - not on old firmware */}
      <Show when={!isOldFirmware}>
        <SettingsSection title={m.settings_sectionInfo()}>
          <Show when={isCraftyPlus}>
            <SettingRow label={m.settings_locateDevice()}>
              <Button
                variant="secondary"
                disabled={derived.isFindMyActive()}
                onClick={actions.findMyDevice}
              >
                <MapPin />
                {derived.isFindMyActive()
                  ? m.settings_findMyDeviceRunning()
                  : m.settings_findMyDevice()}
              </Button>
            </SettingRow>
          </Show>
          <Show
            when={canRunDiagnostics}
            fallback={
              <p class="text-muted-foreground text-sm">
                {m.crafty_diagnosticsUnavailable()}
              </p>
            }
          >
            <AnalysisSection run={actions.runAnalysis} />
          </Show>
        </SettingsSection>
        <Show when={canFactoryReset}>
          <SettingsSection title={m.settings_sectionDanger()}>
            <FactoryReset onReset={actions.factoryReset} />
          </SettingsSection>
        </Show>
      </Show>
    </>
  );
};
