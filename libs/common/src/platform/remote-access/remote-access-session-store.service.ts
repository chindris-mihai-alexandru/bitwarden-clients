import { firstValueFrom } from "rxjs";

import type { RatSessionStore } from "@bitwarden/sdk-internal";

import { GlobalState, KeyDefinition, StateProvider } from "../state";

import { REMOTE_ACCESS_DISK } from "./remote-access-state";

/** Persisted session record shape. */
interface StoredSession {
  fingerprint: string;
  name: string | null;
  lastConnected: number;
  transportState: number[] | null;
}

const SESSION_RECORDS = KeyDefinition.record<StoredSession, string>(
  REMOTE_ACCESS_DISK,
  "sessions",
  {
    deserializer: (value: StoredSession) => value,
  },
);

/**
 * Implements the WASM-expected `RatSessionStore` interface,
 * backed by global disk state via `StateProvider`.
 */
export class RemoteAccessSessionStoreService {
  private state: GlobalState<Record<string, StoredSession>>;

  constructor(stateProvider: StateProvider) {
    this.state = stateProvider.getGlobal(SESSION_RECORDS);
  }

  /**
   * Returns a plain object conforming to the `RatSessionStore` interface
   * expected by the WASM `WasmUserClient.create()`.
   */
  asWasmStore(): RatSessionStore {
    return {
      has_session: (fingerprint: string) => this.hasSession(fingerprint),
      cache_session: (fingerprint: string) => this.cacheSession(fingerprint),
      remove_session: (fingerprint: string) => this.removeSession(fingerprint),
      clear: () => this.clear(),
      list_sessions: () => this.listSessions(),
      update_last_connected: (fingerprint: string) => this.updateLastConnected(fingerprint),
      save_transport_state: (fingerprint: string, state: Uint8Array) =>
        this.saveTransportState(fingerprint, state),
      load_transport_state: (fingerprint: string) => this.loadTransportState(fingerprint),
    };
  }

  private async getRecords(): Promise<Record<string, StoredSession>> {
    return (await firstValueFrom(this.state.state$)) ?? {};
  }

  private async hasSession(fingerprint: string): Promise<boolean> {
    const records = await this.getRecords();
    return fingerprint in records;
  }

  private async cacheSession(fingerprint: string): Promise<void> {
    await this.state.update((s) => ({
      ...s,
      [fingerprint]: {
        fingerprint,
        name: null,
        lastConnected: Date.now(),
        transportState: null,
        ...s?.[fingerprint],
      },
    }));
  }

  private async removeSession(fingerprint: string): Promise<void> {
    await this.state.update((s) => {
      const newState = { ...s };
      delete newState[fingerprint];
      return newState;
    });
  }

  private async clear(): Promise<void> {
    await this.state.update(() => ({}));
  }

  private async listSessions(): Promise<
    Array<{ fingerprint: string; name: string | null; lastConnected: number }>
  > {
    const records = await this.getRecords();
    return Object.values(records).map((r) => ({
      fingerprint: r.fingerprint,
      name: r.name,
      lastConnected: r.lastConnected,
    }));
  }

  private async updateLastConnected(fingerprint: string): Promise<void> {
    await this.state.update((s) => {
      const existing = s?.[fingerprint];
      if (existing == null) {
        return s ?? {};
      }
      return {
        ...s,
        [fingerprint]: { ...existing, lastConnected: Date.now() },
      };
    });
  }

  private async saveTransportState(fingerprint: string, state: Uint8Array): Promise<void> {
    await this.state.update((s) => {
      const existing = s?.[fingerprint];
      if (existing == null) {
        return s ?? {};
      }
      return {
        ...s,
        [fingerprint]: { ...existing, transportState: Array.from(state) },
      };
    });
  }

  private async loadTransportState(fingerprint: string): Promise<Uint8Array | null> {
    const records = await this.getRecords();
    const session = records[fingerprint];
    if (session?.transportState == null) {
      return null;
    }
    return new Uint8Array(session.transportState);
  }
}
