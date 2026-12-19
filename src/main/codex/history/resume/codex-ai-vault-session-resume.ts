import {
  isolatesCodexHistory,
  type CodexHistorySettings
} from '../../../../shared/settings/codex-history-isolation'
import { requirePrivateCodexHome, detachLinkedCodexRollout } from '../codex-private-history'
import { parseCodexRolloutThreadId } from '../rollouts/codex-rollout-thread-id'
import { moveCodexThreadIntoAccountHome } from './codex-thread-account-move'
import type {
  AiVaultPrepareSessionResumeArgs,
  AiVaultPrepareSessionResumeResult
} from '../../../../shared/ai-vault/resume/ai-vault-resume-preparation'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { parseWslUncPath } from '../../../../shared/file-access/wsl-paths'
import type { CodexRuntimeHomeService } from '../../../codex-accounts/runtime-home-service'
import { getSystemCodexHomePath } from '../../configuration/homes/codex-home-paths'
import { prepareLegacySharedCodexSessionResume } from './codex-legacy-session-resume'
import {
  resolveTrustedCodexSessionResumeHome,
  trustedCodexResumeHomes
} from './codex-session-resume-home'

type CodexAiVaultRuntimeHome = Pick<
  CodexRuntimeHomeService,
  | 'isHostSystemDefaultRealHomeSelected'
  | 'resolveSelectedHostAccountCodexHomePathForResume'
  | 'getHostCodexHomePathsForSessionDiscovery'
>

type CodexAiVaultResumeOptions = {
  settings: CodexHistorySettings
  runtimeHome: CodexAiVaultRuntimeHome | null
  systemCodexHomePath: string | undefined
  /** Readies a home a pane will pin as CODEX_HOME instead of the selected account's. */
  preparePinnedLaunchHome: (home: string) => Promise<void>
}

export type NativeCodexResumePreparation = (
  args: AiVaultPrepareSessionResumeArgs,
  nativeSystemHomePath?: string
) => Promise<AiVaultPrepareSessionResumeResult>

/** Native adoption supplies its execution target; History keeps its configured storage target. */
export function codexAiVaultSessionResumePreparation(
  getOptions: () => CodexAiVaultResumeOptions
): NativeCodexResumePreparation {
  return (args, nativeSystemHomePath) => {
    const options = getOptions()
    return prepareCodexAiVaultSessionResume(args, {
      ...options,
      systemCodexHomePath: nativeSystemHomePath ?? options.systemCodexHomePath
    })
  }
}

/** Keeps window and serve AI Vault resumes behind the same refusing account-home gate. */
export async function prepareCodexAiVaultSessionResume(
  args: AiVaultPrepareSessionResumeArgs,
  options: CodexAiVaultResumeOptions
): Promise<AiVaultPrepareSessionResumeResult> {
  // The legacy migration can write to the personal home before the pane even starts.
  if (
    args.agent === 'codex' &&
    args.executionHostId === LOCAL_EXECUTION_HOST_ID &&
    isolatesCodexHistory(options.settings, false)
  ) {
    const runtime = options.runtimeHome
    const selected = runtime?.resolveSelectedHostAccountCodexHomePathForResume() ?? null
    await requirePrivateCodexHome(selected)
    const thread = parseCodexRolloutThreadId(args.filePath)
    const source =
      runtime &&
      (await resolveTrustedCodexSessionResumeHome({
        transcriptPath: args.filePath,
        trustedCodexHomes: trustedCodexResumeHomes(runtime, getSystemCodexHomePath())
      }))
    if (
      !selected ||
      !source ||
      !thread ||
      (args.sessionId && args.sessionId.toLowerCase() !== thread.threadId)
    ) {
      throw new Error('The Codex conversation could not be verified for a private resume.')
    }
    if (normalizeRuntimePathForComparison(source) !== normalizeRuntimePathForComparison(selected)) {
      await moveCodexThreadIntoAccountHome({
        threadId: thread.threadId,
        fromHome: source,
        toHome: selected,
        privateCopy: true
      })
    }
    await detachLinkedCodexRollout(selected, thread.threadId)
    await options.preparePinnedLaunchHome(selected)
    return { useRealCodexHome: false, substituteCodexHome: selected }
  }
  const result = await prepareLegacySharedCodexSessionResume(args, {
    isHostSystemDefaultRealHomeSelected: () =>
      options.runtimeHome?.isHostSystemDefaultRealHomeSelected() === true,
    getSelectedHostAccountCodexHomePath: () =>
      options.runtimeHome?.resolveSelectedHostAccountCodexHomePathForResume() ?? null,
    systemCodexHomePath: options.systemCodexHomePath
  })
  // Forks have no provider session to trigger spawn-time setup; ready retained row homes here.
  if (args.fork && !result.useRealCodexHome && !result.substituteCodexHome) {
    try {
      await readyForkLaunchHome(args, options)
    } catch (error) {
      // Why: hook setup is best-effort; the fork still launches without it.
      console.warn('[codex-ai-vault-resume] could not ready the fork launch home:', error)
    }
  }
  return result
}

async function readyForkLaunchHome(
  args: AiVaultPrepareSessionResumeArgs,
  options: CodexAiVaultResumeOptions
): Promise<void> {
  if (
    !options.runtimeHome ||
    !args.codexHome ||
    args.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    parseWslUncPath(args.codexHome) !== null
  ) {
    return
  }
  // Only a home this host lists that holds this rollout: the proof a resume needs before it pins one.
  const home = await resolveTrustedCodexSessionResumeHome({
    transcriptPath: args.filePath,
    trustedCodexHomes: trustedCodexResumeHomes(options.runtimeHome, getSystemCodexHomePath())
  })
  if (
    home &&
    normalizeRuntimePathForComparison(home) === normalizeRuntimePathForComparison(args.codexHome)
  ) {
    await options.preparePinnedLaunchHome(home)
  }
}
