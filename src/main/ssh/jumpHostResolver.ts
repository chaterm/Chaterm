import { connectAssetInfo } from '../storage/database'
import { buildJumpHostAuth, createJumpHostTunnel } from './jumpHost'
import type { JumpHostTunnel } from './jumpHost'

// Resolve the jump host asset by uuid and open a tunnel through it to
// (targetHost:targetPort). The caller owns `jumpClient` and must end it when
// the target connection closes.
export async function createJumpHostTunnelByUuid(jumpHostUuid: string, targetHost: string, targetPort: number): Promise<JumpHostTunnel> {
  const jumpAsset = await connectAssetInfo(jumpHostUuid)
  if (!jumpAsset) {
    throw new Error('Jump host asset not found')
  }
  return createJumpHostTunnel(buildJumpHostAuth(jumpAsset), targetHost, targetPort)
}
