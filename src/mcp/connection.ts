/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ServerConnection } from '@jupyterlab/services';
import fetch, { RequestInfo, RequestInit, Response } from 'node-fetch';
import { ColabClient } from '../colab/client';
import {
  COLAB_RUNTIME_PROXY_TOKEN_HEADER,
  COLAB_TUNNEL_HEADER,
} from '../colab/headers';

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
   * @throws Error if no active Colab runtime is found.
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

    const authenticatedFetch = this.createAuthenticatedFetch(proxy.token);

    const settings = ServerConnection.makeSettings({
      baseUrl: proxy.url.endsWith('/') ? proxy.url : `${proxy.url}/`,
      token: proxy.token,
      appendToken: false,
      fetch: authenticatedFetch as never,
    });

    return { endpoint: assignment.endpoint, settings };
  }

  private createAuthenticatedFetch(proxyToken: string): FetchFn {
    return (url, init) => {
      const headers: Record<string, string> = {};

      if (init?.headers) {
        const existing = init.headers as Record<string, string>;
        for (const [key, value] of Object.entries(existing)) {
          headers[key] = value;
        }
      }

      headers[COLAB_RUNTIME_PROXY_TOKEN_HEADER.key] = proxyToken;
      headers[COLAB_TUNNEL_HEADER.key] = COLAB_TUNNEL_HEADER.value;

      return fetch(url, { ...init, headers });
    };
  }
}
