import { firstValueFrom } from "rxjs";

import { ratGenerateIdentity, ratGetFingerprint } from "@bitwarden/sdk-internal";

import { SdkLoadService } from "../abstractions/sdk/sdk-load.service";
import { GlobalState, KeyDefinition, StateProvider } from "../state";

import { RemoteAccessIdentityService } from "./remote-access-identity.service";
import { REMOTE_ACCESS_DISK } from "./remote-access-state";

/** State key stores COSE keypair bytes as a JSON-serializable number array. */
const IDENTITY_KEYPAIR = new KeyDefinition<number[] | null>(REMOTE_ACCESS_DISK, "identityKeypair", {
  deserializer: (value: number[] | null) => value,
});

/**
 * Default implementation of {@link RemoteAccessIdentityService}.
 * Stores the device-level identity keypair in global (non-user) state on disk.
 */
export class DefaultRemoteAccessIdentityService implements RemoteAccessIdentityService {
  private state: GlobalState<number[] | null>;

  constructor(stateProvider: StateProvider) {
    this.state = stateProvider.getGlobal(IDENTITY_KEYPAIR);
  }

  async getOrCreateIdentity(): Promise<Uint8Array> {
    const existing = await firstValueFrom(this.state.state$);
    if (existing != null) {
      return new Uint8Array(existing);
    }

    await SdkLoadService.Ready;
    const coseBytes = ratGenerateIdentity();
    const asArray = Array.from(coseBytes);
    await this.state.update(() => asArray);
    return coseBytes;
  }

  async getFingerprint(): Promise<string> {
    const identity = await this.getOrCreateIdentity();
    await SdkLoadService.Ready;
    return ratGetFingerprint(identity);
  }

  async clearIdentity(): Promise<void> {
    await this.state.update(() => null);
  }
}
