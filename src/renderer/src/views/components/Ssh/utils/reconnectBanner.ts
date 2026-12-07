export type ReconnectBannerState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'attempting'; current: number; max: number }
  | { status: 'waitingRetry'; seconds: number }
  | { status: 'offline' }
  | { status: 'failed'; max: number }

/** States in which a click on the banner can start a manual reconnect. */
export const canReconnectManually = (state: ReconnectBannerState): boolean =>
  state.status === 'disconnected' || state.status === 'waitingRetry' || state.status === 'failed'
