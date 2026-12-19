import { randomUUID } from 'node:crypto'
import { lstat, readFile, realpath, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { normalizeRuntimePathForComparison } from '../../../shared/file-access/cross-platform-path'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { isPerAccountManagedCodexHome } from '../../../shared/ai-vault/resume/ai-vault-resume-preparation'
import {
  readCodexConfiguredSqliteHome,
  hasCodexSqliteHomeConfig
} from '../configuration/toml/config-toml-shared-sqlite-home'
import { codexDatedRolloutRelativePath } from './resume/codex-session-resume-home'
import { UNSHARE_PENDING } from './shared-store/codex-account-history-fastpath'
import { stageRolloutCopy, removeStagedCopy } from './rollouts/codex-rollout-staged-copy'
import { linkCodexRolloutUnlessHeld } from './rollouts/codex-rollout-deletion-guard'
import { resolveSessionFilePath } from '../../native-chat/session-file-resolver'

function missing(error: unknown): undefined {
  if (!isDefinitiveAbsence(error)) {
    throw error
  }
  return undefined
}

const historyUnavailable =
  'Orca could not confirm a private Codex history. Check the account’s sessions folder and sqlite_home before retrying.'

export async function requirePrivateCodexHome(
  home: string | null,
  env?: NodeJS.ProcessEnv
): Promise<void> {
  if (!home || !isPerAccountManagedCodexHome(home)) {
    throw new Error(
      'To keep Codex history private, select a managed Codex account in Settings → AI Provider Accounts on this host.'
    )
  }
  const [canonicalHome, sessions, archived, pending, config] = await Promise.all([
    realpath(home),
    lstat(join(home, 'sessions')).catch(missing),
    lstat(join(home, 'archived_sessions')).catch(missing),
    lstat(join(home, UNSHARE_PENDING)).catch(missing),
    readFile(join(home, 'config.toml'), 'utf8').catch(missing)
  ])
  const sqliteHome = hasCodexSqliteHomeConfig(config ?? '')
    ? readCodexConfiguredSqliteHome(config ?? '')
    : undefined
  const outsideHome = (value: string | undefined | null): boolean =>
    value !== undefined &&
    (!value || normalizeRuntimePathForComparison(value) !== normalizeRuntimePathForComparison(home))
  if (
    !isPerAccountManagedCodexHome(canonicalHome) ||
    pending ||
    (sessions && !sessions.isDirectory()) ||
    (archived && !archived.isDirectory()) ||
    outsideHome(sqliteHome) ||
    outsideHome(env?.CODEX_SQLITE_HOME ?? process.env.CODEX_SQLITE_HOME)
  ) {
    throw new Error(historyUnavailable)
  }
}

// An old account handoff may have left two names for one writable transcript.
export async function detachLinkedCodexRollout(home: string, threadId: string): Promise<void> {
  const root = join(home, 'sessions')
  const file = await resolveSessionFilePath('codex', threadId, {
    codexSessionsDirs: [root],
    strictErrors: true,
    includeCompressedCodex: true
  })
  if (!file) {
    return
  }
  const before = await lstat(file, { bigint: true })
  if (
    !before.isFile() ||
    !codexDatedRolloutRelativePath(join(await realpath(home), 'sessions'), await realpath(file))
  ) {
    throw new Error(historyUnavailable)
  }
  if (before.nlink < 2n) {
    return
  }
  const result = await linkCodexRolloutUnlessHeld(file, async () => {
    const staged = join(dirname(file), `.orca-private-${randomUUID()}.tmp`)
    try {
      await stageRolloutCopy(before, file, staged)
      const latest = await lstat(file, { bigint: true })
      if (
        latest.ino !== before.ino ||
        latest.dev !== before.dev ||
        latest.ctimeNs !== before.ctimeNs ||
        latest.size !== before.size
      ) {
        throw new Error(
          'Codex history changed while isolating the session. Retry when the previous turn has finished.'
        )
      }
      await rename(staged, file)
    } finally {
      await removeStagedCopy(staged)
    }
  })
  if (result === 'held') {
    throw new Error('This Codex session is being deleted with its workspace.')
  }
}
