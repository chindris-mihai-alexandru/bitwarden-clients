/**
 * Manages the device-level identity keypair used for RAT proxy authentication.
 * The identity is stored as COSE-encoded bytes and persists across sessions.
 */
export abstract class RemoteAccessIdentityService {
  /** Load or generate the COSE-encoded identity keypair bytes. */
  abstract getOrCreateIdentity(): Promise<Uint8Array>;
  /** Get the hex-encoded fingerprint of the current identity. */
  abstract getFingerprint(): Promise<string>;
  /** Delete the stored identity keypair. */
  abstract clearIdentity(): Promise<void>;
}
