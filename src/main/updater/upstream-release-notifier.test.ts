import { afterEach, expect, it, vi } from 'vitest'
import { fetchPublishedStableReleaseTag } from './releases/updater-latest-stable-release'
import { UpstreamReleaseNotifier } from './upstream-release-notifier'

vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('./releases/updater-latest-stable-release', () => ({
  fetchPublishedStableReleaseTag: vi.fn()
}))

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('offers newer upstream source for review while refusing remote binary installation', async () => {
  vi.useFakeTimers()
  vi.mocked(fetchPublishedStableReleaseTag)
    .mockResolvedValueOnce('v1.4.287')
    .mockResolvedValue('v1.4.288')
  const notifier = new UpstreamReleaseNotifier('1.4.287')
  notifier.setupAutoUpdater(null)
  await vi.advanceTimersByTimeAsync(0)
  expect(notifier.getUpdateStatus().state).toBe('not-available')

  await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
  expect(notifier.getUpdateStatus()).toMatchObject({
    state: 'available',
    releaseUrl: 'https://github.com/stablyai/orca/releases/tag/v1.4.288',
    externallyManaged: true,
    upstreamRelease: true
  })
  expect(() => notifier.downloadRemoteServerUpdate('lab')).toThrow('remote_update_manual_required')
  expect(() => notifier.installRemoteServerUpdate('lab')).toThrow('remote_update_manual_required')
  notifier.downloadUpdate()
  await vi.advanceTimersByTimeAsync(0)
  expect(notifier.getInstallReadiness()).toEqual({ ok: false, reason: 'unsupported-install' })
  expect(notifier.quitAndInstall()).toEqual({ accepted: false, reason: 'unsupported-install' })
  expect(notifier.isQuittingForUpdate()).toBe(false)
  expect(notifier.getUpdateStatus().state).toBe('available')
})
