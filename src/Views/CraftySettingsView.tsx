import { type Component, Show } from "solid-js";
import { AnalysisSection } from "../components/AnalysisSection";
import { AppSettingsSection } from "../components/AppSettingsSection";
import { BatteryDiagnostics } from "../components/crafty/BatteryDiagnostics";
import { PageTitle } from "../components/DeviceShell";
import { FactoryReset } from "../components/FactoryReset";
import { MapPin, TriangleAlert } from "../components/icons";
import {
  InfoRow,
  SettingRow,
  SettingSlider,
  SettingSwitch,
  SettingsSection,
} from "../components/Settings";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Limits } from "../devices/crafty/protocol";
import { m } from "../paraglide/messages";
import { useCrafty } from "../provider/CraftyProvider";
import { formatDuration } from "../utils/heatProgress";

export const CraftySettingsView: Component = () => {
  const {
    state,
    actions,
    derived,
    firmwareVersion,
    isOldFirmware,
    canRunDiagnostics,
    canFactoryReset,
    isCraftyPlus,
  } = useCrafty();

  return (
    <>
      <PageTitle>{m.settings_title()}</PageTitle>

      <Show when={isOldFirmware}>
        <Alert variant="accent">
          <TriangleAlert />
          <AlertDescription>{m.crafty_oldDetected()}</AlertDescription>
        </Alert>
      </Show>

      <SettingsSection title={m.settings_sectionDevice()}>
        <SettingSlider
          label={m.settings_deviceBrightness()}
          valueLabel={`${state.ledBrightness} %`}
          value={state.ledBrightness}
          min={Limits.MIN_BRIGHTNESS}
          max={Limits.MAX_BRIGHTNESS}
          step={10}
          onChange={actions.setLedBrightness}
        />
        {/* Auto shutdown - only on Crafty+ */}
        <Show when={!isOldFirmware}>
          <SettingSlider
            label={m.settings_autoShutdownTime()}
            valueLabel={
              state.autoOffCountdown === null
                ? "-"
                : formatDuration(state.autoOffCountdown)
            }
            value={state.autoOffCountdown ?? Limits.MIN_AUTO_OFF}
            min={Limits.MIN_AUTO_OFF}
            max={Limits.MAX_AUTO_OFF}
            step={30}
            onChange={actions.setAutoOffCountdown}
          />
        </Show>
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
