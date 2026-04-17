/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ServerConnection } from '@jupyterlab/services';
import fetch, { RequestInfo, RequestInit, Response } from 'node-fetch';
import WebSocket from 'ws';
import { ColabClient } from '../colab/client';
import {
  COLAB_CLIENT_AGENT_HEADER,
  COLAB_RUNTIME_PROXY_TOKEN_HEADER,
  COLAB_TUNNEL_HEADER,
} from '../colab/headers';

/**
 * XSSI prefix pattern prepended by the Colab tunnel proxy to JSON
 * responses. The prefix is `)]}'` optionally followed by a newline.
 * Some endpoints include the newline, others don't, so we match
 * both variants.
 */
const XSSI_REGEX = /^\)\]\}'\n?/;

/**
 * Shape of a Request polyfill object from `@jupyterlab/services`
 * (via `@lumino/polling`). These objects are not standard `Request`
 * instances, so we extract their properties explicitly.
 */
interface JupyterRequest {
  /** The fully-qualified request URL. */
  url: string;
  /** The HTTP method (GET, POST, etc.). */
  method: string;
  /** Headers with an iterable `entries()` method. */
  headers: { entries(): Iterable<[string, string]> };
  /** Returns the body as text. */
  text(): Promise<string>;
}

/**
 * The result of resolving a Colab runtime connection.
 */
export interface ResolvedConnection {
  /** The Colab endpoint identifier. */
  endpoint: string;
  /** Jupyter server connection settings for `@jupyterlab/services`. */
  settings: ServerConnection.ISettings;
}

/**
 * A fetch function signature compatible with `node-fetch`.
 */
type FetchFn = (url: RequestInfo, init?: RequestInit) => Promise<Response>;

/**
 * Resolves the user's active Colab assignment into Jupyter server
 * connection settings suitable for `@jupyterlab/services`.
 *
 * Stateless — each call queries the Colab API for the latest
 * assignment and refreshes the proxy token.
 */
export class ConnectionResolver {
  /**
   * Creates a new {@link ConnectionResolver}.
   *
   * @param colabClient - The Colab API client to use for
   * resolving assignments and proxy tokens.
   */
  constructor(private readonly colabClient: ColabClient) {}

  /**
   * Resolves the latest active Colab runtime assignment into
   * connection settings.
   *
   * @returns The resolved connection containing the endpoint
   * identifier and Jupyter server connection settings.
   * @throws If no active Colab runtime is found.
   */
  async resolve(): Promise<ResolvedConnection> {
    const assignments = await this.colabClient.listAssignments();
    if (assignments.length === 0) {
      throw new Error(
        'No active Colab runtime found. ' +
          'Use colab_assign_server to provision one first.',
      );
    }

    const assignment = assignments[0];
    const proxy = await this.colabClient.refreshConnection(assignment.endpoint);

    const baseUrl = proxy.url.endsWith('/') ? proxy.url : `${proxy.url}/`;

    const authenticatedFetch = this.createAuthenticatedFetch(proxy.token);

    const ProxiedWebSocket = this.createProxiedWebSocket(proxy.token);

    const settings = ServerConnection.makeSettings({
      baseUrl,
      wsUrl: baseUrl.replace(/^http/, 'ws'),
      token: proxy.token,
      appendToken: false,
      fetch: authenticatedFetch as never,
      WebSocket: ProxiedWebSocket as never,
    });

    return { endpoint: assignment.endpoint, settings };
  }

  /**
   * Creates a WebSocket subclass that injects Colab proxy headers.
   * This is a simplified version of `colabProxyWebSocket` from the
   * VS Code extension — it only adds auth headers, without the VS Code
   * specific ephemeral auth handling.
   *
   * @param proxyToken - The Colab runtime proxy token.
   * @returns A WebSocket subclass with injected headers.
   */
  private createProxiedWebSocket(proxyToken: string): typeof WebSocket {
    const colabHeaders: Record<string, string> = {
      [COLAB_RUNTIME_PROXY_TOKEN_HEADER.key]: proxyToken,
      [COLAB_CLIENT_AGENT_HEADER.key]: COLAB_CLIENT_AGENT_HEADER.value,
    };

    return class ColabMcpWebSocket extends WebSocket {
      constructor(
        address: string | URL,
        protocols?: string | string[] | WebSocket.ClientOptions,
        options?: WebSocket.ClientOptions,
      ) {
        const addHeaders = (
          opts?: WebSocket.ClientOptions,
        ): WebSocket.ClientOptions => ({
          ...opts,
          headers: { ...opts?.headers, ...colabHeaders },
        });

        if (typeof protocols === 'object' && !Array.isArray(protocols)) {
          super(address, addHeaders(protocols));
        } else {
          super(address, protocols, addHeaders(options));
        }
      }
    } as typeof WebSocket;
  }

  private createAuthenticatedFetch(proxyToken: string): FetchFn {
    return async (url, init) => {
      const { resolvedUrl, resolvedInit } = await extractRequestPrimitives(
        url,
        init,
      );

      // Inject Colab proxy headers.
      const headers: Record<string, string> = {
        ...(resolvedInit.headers as Record<string, string>),
      };
      headers[COLAB_RUNTIME_PROXY_TOKEN_HEADER.key] = proxyToken;
      headers[COLAB_TUNNEL_HEADER.key] = COLAB_TUNNEL_HEADER.value;
      resolvedInit.headers = headers;

      const response = await fetch(resolvedUrl, resolvedInit);

      // @jupyterlab/services expects specific HTTP status codes that
      // differ from what Colab's tunnel proxy actually returns (always
      // 200 OK). Patch the status for endpoints that expect 201 or 204.
      const method = resolvedInit.method?.toUpperCase();
      const isSessionOrKernelCreate =
        method === 'POST' &&
        (/\/api\/sessions\/?$/.test(resolvedUrl) ||
          /\/api\/kernels\/?$/.test(resolvedUrl));
      const isDeleteOp = method === 'DELETE';

      let patchedStatus: number | undefined;
      if (isSessionOrKernelCreate && response.status === 200) {
        patchedStatus = 201;
      } else if (isDeleteOp && response.status === 200) {
        patchedStatus = 204;
      }

      return createResponseProxy(response, patchedStatus);
    };
  }
}

/**
 * Extracts URL, method, headers, and body from a `node-fetch`
 * {@link RequestInfo} argument.
 *
 * `@jupyterlab/services` passes a polyfill `Request` object (from
 * `@lumino/polling`) rather than a plain string. This function
 * normalizes both cases into a `{ resolvedUrl, resolvedInit }` pair
 * suitable for `node-fetch`.
 *
 * @param url - The URL or Request polyfill object.
 * @param init - Optional `RequestInit` overrides.
 * @returns The resolved URL string and normalized init object.
 */
async function extractRequestPrimitives(
  url: RequestInfo,
  init?: RequestInit,
): Promise<{ resolvedUrl: string; resolvedInit: RequestInit }> {
  const resolvedInit: RequestInit = { ...init };

  if (typeof url === 'string') {
    return { resolvedUrl: url, resolvedInit };
  }

  // The Request object is from @jupyterlab/services' polyfill
  // (via @lumino/polling). Extract URL, method, headers, and body text.
  const req = url as JupyterRequest;
  const resolvedUrl = req.url;
  resolvedInit.method = req.method;

  // Copy headers from the Request object.
  const reqHeaders: Record<string, string> = {};
  for (const [key, value] of req.headers.entries()) {
    reqHeaders[key] = value;
  }
  resolvedInit.headers = reqHeaders;

  // Extract the body as text for POST/PATCH requests.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const bodyText = await req.text();
    if (bodyText) {
      resolvedInit.body = bodyText;
    }
  }

  return { resolvedUrl, resolvedInit };
}

/**
 * Wraps a `node-fetch` {@link Response} in a `Proxy` that:
 *
 * 1. Strips the {@link XSSI_PREFIX} from `.text()` and `.json()`
 * so `@jupyterlab/services` can parse Colab tunnel responses.
 * 2. Optionally patches the HTTP status code (Colab's tunnel
 * normalizes many responses to 200 OK).
 *
 * @param response - The original `node-fetch` response.
 * @param patchedStatus - If provided, overrides the response
 * status.
 * @returns A proxied response with XSSI stripping and optional
 * status patching.
 */
export function createResponseProxy(
  response: Response,
  patchedStatus?: number,
): Response {
  // Cache the cleaned body text so it survives multiple reads.
  // node-fetch body streams can only be consumed once, but
  // @jupyterlab/services may call both .text() and .json() or
  // call .text() from an error handler after .json() already read.
  let cachedBody: string | null = null;

  async function getBody(): Promise<string> {
    if (cachedBody === null) {
      const raw = await response.text();
      cachedBody = raw.replace(XSSI_REGEX, '');
    }
    return cachedBody;
  }

  return new Proxy(response, {
    get(target, prop, receiver): unknown {
      if (prop === 'status' && patchedStatus !== undefined) {
        return patchedStatus;
      }
      if (prop === 'text') {
        return () => getBody();
      }
      if (prop === 'json') {
        return async () => JSON.parse(await getBody()) as unknown;
      }
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value === 'function') {
        return (value as (...args: unknown[]) => unknown).bind(target);
      }
      return value;
    },
  });
}
