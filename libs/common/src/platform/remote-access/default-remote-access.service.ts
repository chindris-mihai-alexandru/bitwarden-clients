import { BehaviorSubject, Observable, Subject } from "rxjs";

import { WasmUserClient } from "@bitwarden/sdk-internal";

import { LogService } from "../abstractions/log.service";
import { SdkLoadService } from "../abstractions/sdk/sdk-load.service";

import {
  CredentialData,
  RemoteAccessConnectionState,
  RemoteAccessEvent,
} from "./remote-access-event";
import { RemoteAccessIdentityService } from "./remote-access-identity.service";
import {
  ProxyMessageHandler,
  RemoteAccessProxyClientService,
} from "./remote-access-proxy-client.service";
import { RemoteAccessSessionStoreService } from "./remote-access-session-store.service";
import { RemoteAccessService } from "./remote-access.service";

/**
 * Default orchestration implementation of {@link RemoteAccessService}.
 * Bridges the WASM `WasmUserClient` with browser WebSocket transport and Angular observables.
 */
export class DefaultRemoteAccessService implements RemoteAccessService {
  private eventSubject = new Subject<RemoteAccessEvent>();
  private connectionStateSubject = new BehaviorSubject<RemoteAccessConnectionState>(
    RemoteAccessConnectionState.Disconnected,
  );

  readonly events$: Observable<RemoteAccessEvent> = this.eventSubject.asObservable();
  readonly connectionState$: Observable<RemoteAccessConnectionState> =
    this.connectionStateSubject.asObservable();

  private wasmClient: WasmUserClient | null = null;

  constructor(
    private proxyUrl: string,
    private identityService: RemoteAccessIdentityService,
    private sessionStoreService: RemoteAccessSessionStoreService,
    private logService: LogService,
  ) {}

  async startPsk(): Promise<void> {
    await this.start("psk");
  }

  async startRendezvous(): Promise<void> {
    await this.start("rendezvous");
  }

  async respondCredential(
    requestId: string,
    sessionId: string,
    approved: boolean,
    credential?: CredentialData,
  ): Promise<void> {
    if (this.wasmClient == null) {
      throw new Error("Remote access session not active");
    }

    await this.wasmClient.respond_credential(requestId, sessionId, approved, credential ?? null);
  }

  async stop(): Promise<void> {
    if (this.wasmClient != null) {
      this.wasmClient.free();
      this.wasmClient = null;
    }
    this.connectionStateSubject.next(RemoteAccessConnectionState.Disconnected);
  }

  private async start(mode: "psk" | "rendezvous"): Promise<void> {
    if (this.wasmClient != null) {
      await this.stop();
    }

    this.connectionStateSubject.next(RemoteAccessConnectionState.Connecting);

    try {
      await SdkLoadService.Ready;

      const identityCose = await this.identityService.getOrCreateIdentity();
      const proxyClient = new RemoteAccessProxyClientService(
        this.proxyUrl,
        identityCose,
        this.logService,
      );
      const sessionStore = this.sessionStoreService.asWasmStore();
      const proxyWasm = proxyClient.asWasmClient();

      this.wasmClient = await WasmUserClient.create(identityCose, sessionStore, proxyWasm);

      // Wire incoming proxy messages to the WASM client
      const messageHandler: ProxyMessageHandler = (message) => {
        try {
          if ("Send" in message) {
            const { source, destination, payload } = message.Send;
            this.wasmClient?.push_incoming_message(
              this.bytesToHex(source),
              this.bytesToHex(destination),
              new Uint8Array(payload),
            );
          } else if ("RendevouzInfo" in message) {
            const info = message.RendevouzInfo;
            const code = typeof info === "string" ? info : info.code;
            this.wasmClient?.push_incoming_rendezvous(code);
          } else if ("IdentityInfo" in message) {
            const { fingerprint, identity } = message.IdentityInfo;
            this.wasmClient?.push_incoming_identity(
              this.bytesToHex(fingerprint),
              new Uint8Array(identity.cose_key_bytes),
            );
          }
        } catch (e) {
          this.logService.error("[RemoteAccess] Error forwarding message to WASM", e);
        }
      };
      proxyClient.setMessageHandler(messageHandler);

      // Event handler bridges WASM events to the RxJS subject
      const eventHandler = {
        on_event: (event: object) => {
          this.eventSubject.next(event as RemoteAccessEvent);
        },
      };

      if (mode === "psk") {
        this.wasmClient.enable_psk(eventHandler);
      } else {
        this.wasmClient.enable_rendezvous(eventHandler);
      }

      this.connectionStateSubject.next(RemoteAccessConnectionState.Connected);
    } catch (e) {
      this.logService.error("[RemoteAccess] Failed to start session", e);
      this.connectionStateSubject.next(RemoteAccessConnectionState.Error);
      throw e;
    }
  }

  private bytesToHex(bytes: number[]): string {
    return bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}
