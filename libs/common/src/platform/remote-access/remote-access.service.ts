import { Observable } from "rxjs";

import {
  CredentialData,
  RemoteAccessConnectionState,
  RemoteAccessEvent,
} from "./remote-access-event";

/**
 * Orchestrates remote access sessions: connecting to the proxy,
 * running the WASM event loop, and surfacing events to Angular.
 */
export abstract class RemoteAccessService {
  /** Stream of events from the WASM user client. */
  abstract readonly events$: Observable<RemoteAccessEvent>;
  /** Current connection state. */
  abstract readonly connectionState$: Observable<RemoteAccessConnectionState>;
  /** Start a PSK-based remote access session. */
  abstract startPsk(): Promise<void>;
  /** Start a rendezvous-based remote access session. */
  abstract startRendezvous(): Promise<void>;
  /** Respond to a credential request from the remote client. */
  abstract respondCredential(
    requestId: string,
    sessionId: string,
    approved: boolean,
    credential?: CredentialData,
  ): Promise<void>;
  /** Stop the current remote access session and release resources. */
  abstract stop(): Promise<void>;
}
