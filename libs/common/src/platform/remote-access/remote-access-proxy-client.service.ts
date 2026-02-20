import { ratSignChallenge } from "@bitwarden/sdk-internal";
import type { RatProxyClient } from "@bitwarden/sdk-internal";

import { LogService } from "../abstractions/log.service";
import { SdkLoadService } from "../abstractions/sdk/sdk-load.service";

/**
 * Proxy message types matching the Rust `Messages` enum (serde externally-tagged JSON).
 */
type ProxyIncomingMessage =
  | { AuthChallenge: unknown }
  | { RendevouzInfo: { code: string } | string }
  | {
      IdentityInfo: {
        fingerprint: number[];
        identity: { cose_key_bytes: number[] };
      };
    }
  | {
      Send: {
        source: number[];
        destination: number[];
        payload: number[];
      };
    };

/** Callback for incoming proxy messages after authentication. */
export type ProxyMessageHandler = (message: ProxyIncomingMessage) => void;

/**
 * Implements the WASM-expected `RatProxyClient` interface using the browser WebSocket API.
 * Handles the authentication handshake (challenge/response) transparently.
 */
export class RemoteAccessProxyClientService {
  private ws: WebSocket | null = null;
  private messageHandler: ProxyMessageHandler | null = null;
  private identityCose: Uint8Array;

  constructor(
    private proxyUrl: string,
    identityCose: Uint8Array,
    private logService: LogService,
  ) {
    this.identityCose = identityCose;
  }

  /** Register a handler for incoming proxy messages (called after auth completes). */
  setMessageHandler(handler: ProxyMessageHandler): void {
    this.messageHandler = handler;
  }

  /**
   * Returns a plain object conforming to the `RatProxyClient` interface
   * expected by the WASM `WasmUserClient.create()`.
   */
  asWasmClient(): RatProxyClient {
    return {
      connect: () => this.connect(),
      request_rendezvous: () => this.requestRendezvous(),
      request_identity: (code: string) => this.requestIdentity(code),
      send_to: (fingerprint: string, data: Uint8Array) => this.sendTo(fingerprint, data),
      disconnect: () => this.disconnect(),
    };
  }

  private connect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.proxyUrl);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      let authenticated = false;

      ws.onopen = () => {
        this.logService.info("[RemoteAccess] WebSocket connected, awaiting auth challenge");
      };

      ws.onmessage = async (event: MessageEvent) => {
        try {
          const text =
            typeof event.data === "string"
              ? event.data
              : new TextDecoder().decode(event.data as ArrayBuffer);
          const message = JSON.parse(text) as ProxyIncomingMessage;

          if (!authenticated && "AuthChallenge" in message) {
            await SdkLoadService.Ready;
            const responseJson = ratSignChallenge(text, this.identityCose);
            ws.send(responseJson);
            authenticated = true;
            resolve();
            return;
          }

          if (authenticated && this.messageHandler != null) {
            this.messageHandler(message);
          }
        } catch (e) {
          this.logService.error("[RemoteAccess] Error processing WebSocket message", e);
        }
      };

      ws.onerror = (event: Event) => {
        this.logService.error("[RemoteAccess] WebSocket error", event);
        if (!authenticated) {
          reject(new Error("WebSocket connection failed"));
        }
      };

      ws.onclose = () => {
        this.logService.info("[RemoteAccess] WebSocket closed");
        this.ws = null;
      };
    });
  }

  private async requestRendezvous(): Promise<void> {
    this.send(JSON.stringify("GetRendevouz"));
  }

  private async requestIdentity(code: string): Promise<void> {
    this.send(JSON.stringify({ GetIdentity: code }));
  }

  private async sendTo(fingerprint: string, data: Uint8Array): Promise<void> {
    const fingerprintBytes = this.hexToBytes(fingerprint);
    const payload = Array.from(data);
    this.send(
      JSON.stringify({
        Send: {
          destination: fingerprintBytes,
          payload,
        },
      }),
    );
  }

  private async disconnect(): Promise<void> {
    if (this.ws != null) {
      this.ws.close();
      this.ws = null;
    }
  }

  private send(data: string): void {
    if (this.ws == null || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket is not connected");
    }
    this.ws.send(data);
  }

  private hexToBytes(hex: string): number[] {
    const bytes: number[] = [];
    for (let i = 0; i < hex.length; i += 2) {
      bytes.push(parseInt(hex.substring(i, i + 2), 16));
    }
    return bytes;
  }
}
