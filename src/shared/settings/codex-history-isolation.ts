export type CodexHistorySettings = {
  /** Sharing links whole histories and requires explicit opt-in with isolation off. */
  codexShareHistoryAcrossAccounts?: boolean
  codexHistoryIsolation?: 'all' | 'workers' | 'off'
}

export function isolatesCodexHistory(settings: CodexHistorySettings, worker: boolean): boolean {
  if (settings.codexHistoryIsolation === 'workers') {
    return worker
  }
  return settings.codexHistoryIsolation !== 'off'
}

// The account bridge links entire folders, including worker transcripts.
export function isCodexHistorySharedAcrossAccounts(settings: CodexHistorySettings): boolean {
  return (
    settings.codexHistoryIsolation === 'off' && settings.codexShareHistoryAcrossAccounts === true
  )
}

export function sameCodexHistorySettings(
  a: CodexHistorySettings,
  b: CodexHistorySettings
): boolean {
  return (
    a.codexHistoryIsolation === b.codexHistoryIsolation &&
    a.codexShareHistoryAcrossAccounts === b.codexShareHistoryAcrossAccounts
  )
}
