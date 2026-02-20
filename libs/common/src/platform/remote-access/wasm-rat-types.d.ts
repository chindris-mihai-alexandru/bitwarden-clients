/**
 * Local type declarations for the RAT WASM bindings from `@bitwarden/sdk-internal`.
 * These mirror the Rust `WasmUserClient` and free functions in `rat_client.rs`.
 * Once the sdk-internal npm package is rebuilt to include these exports,
 * this file can be removed and replaced with direct imports.
 */

declare module "@bitwarden/sdk-internal" {
  export interface RatSessionStore {
    has_session(fingerprint: string): Promise<boolean>;
    cache_session(fingerprint: string): Promise<void>;
    remove_session(fingerprint: string): Promise<void>;
    clear(): Promise<void>;
    list_sessions(): Promise<
      Array<{ fingerprint: string; name: string | null; lastConnected: number }>
    >;
    update_last_connected(fingerprint: string): Promise<void>;
    save_transport_state(fingerprint: string, state: Uint8Array): Promise<void>;
    load_transport_state(fingerprint: string): Promise<Uint8Array | null>;
  }

  export interface RatProxyClient {
    connect(): Promise<void>;
    request_rendezvous(): Promise<void>;
    request_identity(code: string): Promise<void>;
    send_to(fingerprint: string, data: Uint8Array): Promise<void>;
    disconnect(): Promise<void>;
  }

  export interface RatEventHandler {
    on_event(event: object): void;
  }

  export class WasmUserClient {
    static create(
      identity_cose_bytes: Uint8Array,
      session_store: RatSessionStore,
      proxy_client: RatProxyClient,
    ): Promise<WasmUserClient>;

    enable_psk(event_handler: RatEventHandler): void;
    enable_rendezvous(event_handler: RatEventHandler): void;

    push_incoming_message(source_hex: string, dest_hex: string, payload: Uint8Array): void;
    push_incoming_rendezvous(code: string): void;
    push_incoming_identity(fingerprint_hex: string, identity_cose: Uint8Array): void;

    respond_credential(
      request_id: string,
      session_id: string,
      approved: boolean,
      credential: object | null,
    ): Promise<void>;

    free(): void;
  }

  export function ratGenerateIdentity(): Uint8Array;
  export function ratGetFingerprint(keypairCose: Uint8Array): string;
  export function ratSignChallenge(challengeJson: string, keypairCose: Uint8Array): string;
}
