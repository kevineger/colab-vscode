/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleAuth } from 'google-auth-library';

const COLAB_SCOPES: string[] = [
  'profile',
  'email',
  'https://www.googleapis.com/auth/colaboratory',
  'https://www.googleapis.com/auth/drive.file',
] as const;

/**
 * Interface for the subset of GoogleAuth used for ADC token retrieval.
 * Exists to enable dependency injection in tests.
 */
interface GoogleAuthClient {
  getAccessToken(): Promise<string>;
}

/**
 * Provides access tokens for authenticating with Google APIs using Application
 * Default Credentials (ADC).
 *
 * Checks for a pre-injected token (via `COLAB_ACCESS_TOKEN` env var) first.
 * Falls back to Application Default Credentials (ADC) when no token is
 * injected.
 */
export class ADCTokenProvider {
  private googleAuth: GoogleAuthClient;

  /**
   * Creates a new TokenProvider.
   *
   * @param injectedToken - A pre-injected access token, typically from the
   * VS Code extension via the `COLAB_ACCESS_TOKEN` environment variable.
   */
  constructor(private readonly injectedToken: string | undefined) {
    const auth = new GoogleAuth({ scopes: COLAB_SCOPES });
    this.googleAuth = {
      getAccessToken: async () => {
        const client = await auth.getClient();
        const tokenResponse = await client.getAccessToken();
        if (!tokenResponse.token) {
          throw new Error('ADC returned no token');
        }
        return tokenResponse.token;
      },
    };
  }

  /**
   * Returns an access token for Google API calls.
   *
   * @returns The access token string.
   * @throws Error if no credentials are available.
   */
  async getAccessToken(): Promise<string> {
    if (this.injectedToken) {
      return this.injectedToken;
    }

    try {
      return await this.googleAuth.getAccessToken();
    } catch (cause) {
      throw new Error(
        'No authentication credentials found. Set COLAB_ACCESS_TOKEN or run ' +
          '`gcloud auth application-default login`.',
        { cause },
      );
    }
  }

  /**
   * Replaces the internal Google Auth client for testing purposes.
   *
   * @param client - A mock GoogleAuthClient implementation.
   */
  setGoogleAuthForTesting(client: GoogleAuthClient): void {
    this.googleAuth = client;
  }
}
