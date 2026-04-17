/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { ADCTokenProvider } from './auth';

describe('TokenProvider', () => {
  afterEach(() => {
    sinon.restore();
  });

  describe('from environment variable', () => {
    it('returns the token from COLAB_ACCESS_TOKEN', async () => {
      const provider = new ADCTokenProvider('test-token-123');
      const token = await provider.getAccessToken();
      expect(token).to.equal('test-token-123');
    });
  });

  describe('from ADC fallback', () => {
    it('throws a descriptive error when no token or ADC is available', async () => {
      const provider = new ADCTokenProvider(undefined);
      provider.setGoogleAuthForTesting({
        getAccessToken: sinon.stub().rejects(new Error('ADC not configured')),
      });
      try {
        await provider.getAccessToken();
        expect.fail('Should have thrown');
      } catch (e) {
        expect((e as Error).message).to.contain(
          'No authentication credentials found',
        );
      }
    });

    it('returns token from ADC when env var is not set', async () => {
      const provider = new ADCTokenProvider(undefined);
      provider.setGoogleAuthForTesting({
        getAccessToken: sinon.stub().resolves('adc-token-456'),
      });
      const token = await provider.getAccessToken();
      expect(token).to.equal('adc-token-456');
    });
  });
});
