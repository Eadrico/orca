import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import type { SettingsHostScope } from '../../host-scope/settings-host-scope'
import {
  SettingsRow,
  SettingsSegmentedControl,
  SettingsSwitchRow
} from '../../form-controls/SettingsFormControls'
import {
  getCodexHistorySharingDescription,
  getCodexHistoryIsolationTitle,
  getCodexHistorySharingTitle,
  getCodexHistorySharingUnsupported,
  getCodexHistorySharingUpdateFailed
} from './codex-history-sharing-copy'
import { useHostSetting, useSettingsHostLabel } from '../../host-scope/use-host-setting'
import { useTranslate } from '@/i18n/use-translate'

export function CodexHistorySharingSetting({
  settings,
  updateSettings,
  hostScope
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => Promise<void> | void
  /** The host whose Codex launches write the history links. */
  hostScope: SettingsHostScope
}): React.JSX.Element {
  const t = useTranslate()
  const hostLabel = useSettingsHostLabel(hostScope.target)
  // The host that launches Codex owns its history links, so the switch reads and writes that host.
  const { setting, update } = useHostSetting({
    owner: hostScope.target,
    settingKey: 'codexShareHistoryAcrossAccounts',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getCodexHistorySharingUpdateFailed(hostLabel)
  })
  const isolation = useHostSetting({
    owner: hostScope.target,
    settingKey: 'codexHistoryIsolation',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getCodexHistorySharingUpdateFailed(hostLabel)
  })
  const mode = isolation.setting.state === 'ready' ? isolation.setting.value : undefined
  const enabled = setting.state === 'ready' ? setting.value : false
  const label = getCodexHistoryIsolationTitle(t)
  const disabled = !hostScope.available
  return (
    <>
      <SettingsRow
        className="[&>div:first-child]:basis-full"
        label={label}
        description={
          isolation.setting.state === 'unsupported'
            ? getCodexHistorySharingUnsupported(hostLabel, t)
            : mode === 'off'
              ? t(
                  'settings.agents.codexIsolation.offHelp',
                  'Conversations use the selected account’s history. System default saves them in your personal Codex history.'
                )
              : mode === 'workers'
                ? t(
                    'settings.agents.codexIsolation.workersHelp',
                    'Workers require a managed account. Other chats follow the selected account. Cross-account sharing stays off.'
                  )
                : t(
                    'settings.agents.codexIsolation.allHelp',
                    'Chats and workers stay in Orca. Select a managed Codex account on this host to start them. Previously shared conversations stay visible.'
                  )
        }
        control={
          mode && (
            <SettingsSegmentedControl
              wrap
              ariaLabel={label}
              value={mode}
              onChange={(value) => void isolation.update(value)}
              options={[
                {
                  value: 'all',
                  label: t('settings.agents.codexIsolation.all', 'All conversations'),
                  disabled
                },
                {
                  value: 'workers',
                  label: t('settings.agents.codexIsolation.workers', 'Workers only'),
                  disabled
                },
                { value: 'off', label: t('settings.agents.codexIsolation.off', 'Off'), disabled }
              ]}
            />
          )
        }
      />
      {(mode === 'off' || isolation.setting.state === 'unsupported') && (
        <SettingsSwitchRow
          label={getCodexHistorySharingTitle(t)}
          description={
            setting.state === 'unsupported'
              ? getCodexHistorySharingUnsupported(hostLabel, t)
              : getCodexHistorySharingDescription(t)
          }
          checked={enabled}
          disabled={setting.state !== 'ready' || !hostScope.available}
          onChange={() => void update(!enabled)}
        />
      )}
    </>
  )
}
