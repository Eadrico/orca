import {
  briefNativeChatActivity,
  briefNativeChatRows
} from '../../../../shared/native-chat/transcript/row-content/native-chat-brief-activity'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { useMemo } from 'react'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'

export function useBotGroupBriefActivity(
  messages: readonly NativeChatMessage[],
  operationId: string,
  receipts: Parameters<typeof briefNativeChatRows>[3],
  working: boolean
) {
  const t = useTranslate()
  const enabled =
    useAppStoreKey(
      'settings',
      (settings) => settings?.nativeChatAppearance?.briefActivity === true
    ) && working
  const shown = useMemo(
    () =>
      enabled
        ? briefNativeChatRows(
            { messages, turnKeys: messages.map(() => operationId) },
            operationId,
            undefined,
            receipts
          )
        : null,
    [enabled, messages, operationId, receipts]
  )
  return {
    messages: shown?.messages ?? messages,
    label: shown
      ? (shown.update ??
        briefNativeChatActivity(shown.activity, t) ??
        t('components.native-chat.status.working', 'Working…'))
      : undefined
  }
}
