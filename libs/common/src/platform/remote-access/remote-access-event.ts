/**
 * Discriminated union mirroring the Rust `UserClientEvent` enum.
 * Events are serialized by serde as externally-tagged JSON objects.
 */
export type RemoteAccessEvent =
  | { Listening: Record<string, never> }
  | { RendevouzCodeGenerated: { code: string } }
  | { PskTokenGenerated: { token: string } }
  | { HandshakeStart: Record<string, never> }
  | { HandshakeProgress: { message: string } }
  | { HandshakeComplete: Record<string, never> }
  | { HandshakeFingerprint: { fingerprint: string } }
  | { CredentialRequest: { domain: string; request_id: string; session_id: string } }
  | { CredentialApproved: { domain: string } }
  | { CredentialDenied: { domain: string } }
  | { ClientDisconnected: Record<string, never> }
  | { Error: { message: string; context?: string } };

/**
 * Credential data matching the Rust `CredentialData` struct.
 * All fields are optional strings.
 */
export interface CredentialData {
  username?: string;
  password?: string;
  totp?: string;
  uri?: string;
  notes?: string;
}

export const RemoteAccessConnectionState = Object.freeze({
  Disconnected: "Disconnected",
  Connecting: "Connecting",
  Connected: "Connected",
  Error: "Error",
} as const);
export type RemoteAccessConnectionState =
  (typeof RemoteAccessConnectionState)[keyof typeof RemoteAccessConnectionState];
