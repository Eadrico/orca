import { app, type BrowserWindow } from 'electron'
import type {
  InstallReadiness,
  QuitAndInstallAdmission
} from '../../shared/updater/update-status-types'
import { compareAppVersions } from '../../shared/app-lifecycle/identity/app-version'
import {
  getReleaseNotesUrlForVersion,
  normalizeTagToVersion
} from '../../shared/updater/release-channel'
import type { RemoteServerUpdateSupport } from '../../shared/remote-runtime/host-catalog/remote-server-update'
import { fetchPublishedStableReleaseTag } from './releases/updater-latest-stable-release'
import { UpdaterSetup, type UpdaterSetupOptions } from './lifecycle/updater-setup'
import {
  AUTO_UPDATE_CHECK_INTERVAL_MS,
  AUTO_UPDATE_RETRY_INTERVAL_MS
} from './lifecycle/updater-state'

export class UpstreamReleaseNotifier extends UpdaterSetup {
  private checking = false
  private manualCheck = false
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly upstreamVersion: string) {
    super()
  }

  override setupAutoUpdater(window: BrowserWindow | null, options?: UpdaterSetupOptions): void {
    this.getMainWindow = options?.getMainWindow ?? (() => window)
    this.updateInstallMode = options?.installMode ?? 'interactive'
    this.persistLastUpdateCheckAt = options?.setLastUpdateCheckAt ?? null
    if (app.isPackaged && !this.timer && !this.checking) {
      this.checkForUpdates()
    }
  }

  override checkForUpdatesFromMenu(): void {
    this.manualCheck = true
    this.sendStatus({ state: 'checking', userInitiated: true })
    this.checkForUpdates()
  }

  override checkForUpdates(): void {
    if (this.checking) {
      return
    }
    this.checking = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    void this.checkRelease()
  }

  private async checkRelease(): Promise<void> {
    let delay = AUTO_UPDATE_RETRY_INTERVAL_MS
    try {
      const tag = await fetchPublishedStableReleaseTag()
      if (!tag) {
        throw new Error('Could not check the official Orca release.')
      }
      const version = normalizeTagToVersion(tag)
      if (compareAppVersions(version, this.upstreamVersion) > 0) {
        this.sendStatus({
          state: 'available',
          version,
          releaseUrl: getReleaseNotesUrlForVersion(version),
          changelog: null,
          externallyManaged: true,
          upstreamRelease: true
        })
      } else {
        this.sendStatus({ state: 'not-available', userInitiated: this.manualCheck || undefined })
      }
      this.persistLastUpdateCheckAt?.(Date.now())
      delay = AUTO_UPDATE_CHECK_INTERVAL_MS
    } catch (error) {
      if (this.manualCheck) {
        this.sendStatus({
          state: 'error',
          message: String(error),
          userInitiated: true,
          retryable: true
        })
      }
    } finally {
      this.manualCheck = false
      this.checking = false
      this.timer = setTimeout(() => this.checkForUpdates(), delay)
      this.timer.unref()
    }
  }

  override getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {
    return {
      installMode: this.updateInstallMode,
      automatic: false,
      reason: 'manual-service-update-required'
    }
  }

  override listAvailableReleaseBuilds(): Promise<never[]> {
    return Promise.resolve([])
  }

  override downloadUpdate(): void {
    // Official installers would replace the fork. Even older clients can only request a release check.
    this.checkForUpdatesFromMenu()
  }

  override getInstallReadiness(): InstallReadiness {
    return { ok: false, reason: 'unsupported-install' }
  }

  override quitAndInstall(): QuitAndInstallAdmission {
    this.sendToMainWindow('updater:quitAndInstallAborted')
    return { accepted: false, reason: 'unsupported-install' }
  }
}
