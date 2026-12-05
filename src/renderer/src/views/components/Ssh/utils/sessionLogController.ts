import { ref } from 'vue'

interface SessionLogApi {
  startSessionLog: (payload: { id: string; label: string }) => Promise<{ success: boolean; filePath?: string; error?: string }>
  writeSessionLog: (payload: { id: string; data: string }) => void
  stopSessionLog: (payload: { id: string }) => Promise<{ success: boolean; filePath: string | null }>
}

/**
 * Renderer half of session log recording. Output is forwarded to the main
 * process, which owns the file. The id is the tab id, so a reconnect inside the
 * same tab keeps appending to the same file.
 */
export const createSessionLogController = (api: SessionLogApi, id: string) => {
  const isRecording = ref(false)
  const filePath = ref('')

  const start = async (label: string): Promise<boolean> => {
    if (isRecording.value) return true
    const result = await api.startSessionLog({ id, label })
    if (!result.success || !result.filePath) return false
    filePath.value = result.filePath
    isRecording.value = true
    return true
  }

  const stop = async (): Promise<string | null> => {
    if (!isRecording.value) return null
    // Flip the flag first so output arriving during the await is not sent to a
    // log that is already closing.
    isRecording.value = false
    const result = await api.stopSessionLog({ id })
    return result.filePath
  }

  const write = (data: string): void => {
    if (isRecording.value && data) api.writeSessionLog({ id, data })
  }

  return { isRecording, filePath, start, stop, write }
}
