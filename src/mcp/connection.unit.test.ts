/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { Response } from 'node-fetch';
import * as sinon from 'sinon';
import { Variant, Shape } from '../colab/api';
import { ColabClient } from '../colab/client';
import { ConnectionResolver, createResponseProxy } from './connection';

describe('ConnectionResolver', () => {
  let colabClientStub: sinon.SinonStubbedInstance<ColabClient>;
  let resolver: ConnectionResolver;

  beforeEach(() => {
    colabClientStub = sinon.createStubInstance(ColabClient);
    resolver = new ConnectionResolver(colabClientStub);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('resolves the latest active assignment', async () => {
    colabClientStub.listAssignments.resolves([
      {
        endpoint: 'abc123',
        accelerator: 'T4',
        variant: Variant.GPU,
        machineShape: Shape.STANDARD,
      },
    ]);
    colabClientStub.refreshConnection.resolves({
      token: 'proxy-token',
      url: 'https://abc123-proxy.googleusercontent.com',
      tokenExpiresInSeconds: 3600,
    });

    const result = await resolver.resolve();

    expect(result.endpoint).to.equal('abc123');
    expect(result.settings.baseUrl).to.equal(
      'https://abc123-proxy.googleusercontent.com/',
    );
    expect(result.settings.token).to.equal('proxy-token');
    expect(colabClientStub.refreshConnection.calledWith('abc123')).to.be.true;
  });

  it('throws when no assignments exist', async () => {
    colabClientStub.listAssignments.resolves([]);

    try {
      await resolver.resolve();
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('No active Colab runtime');
    }
  });
});

describe('createResponseProxy', () => {
  afterEach(() => {
    sinon.restore();
  });

  it("strips XSSI prefix with trailing newline from .text()", async () => {
    const raw = new Response(")]}'\n{\"ok\":true}");
    const proxy = createResponseProxy(raw);
    const text = await proxy.text();
    expect(text).to.equal('{"ok":true}');
  });

  it("strips XSSI prefix without trailing newline from .text()", async () => {
    const raw = new Response(")]}'{}");
    const proxy = createResponseProxy(raw);
    const text = await proxy.text();
    expect(text).to.equal('{}');
  });

  it('passes through responses without XSSI prefix', async () => {
    const raw = new Response('{"ok":true}');
    const proxy = createResponseProxy(raw);
    const text = await proxy.text();
    expect(text).to.equal('{"ok":true}');
  });

  it("strips XSSI prefix from .json()", async () => {
    const raw = new Response(")]}'\n{\"ok\":true}");
    const proxy = createResponseProxy(raw);
    const parsed = (await proxy.json()) as { ok: boolean };
    expect(parsed).to.deep.equal({ ok: true });
  });

  it('supports multiple reads (body caching)', async () => {
    const raw = new Response(")]}'\n{\"ok\":true}");
    const proxy = createResponseProxy(raw);
    const text1 = await proxy.text();
    const text2 = await proxy.text();
    expect(text1).to.equal('{"ok":true}');
    expect(text2).to.equal('{"ok":true}');
  });

  it('.json() works after .text() (cached body)', async () => {
    const raw = new Response(")]}'\n{\"ok\":true}");
    const proxy = createResponseProxy(raw);
    await proxy.text();
    const parsed = (await proxy.json()) as { ok: boolean };
    expect(parsed).to.deep.equal({ ok: true });
  });

  it('patches status code when provided', () => {
    const raw = new Response('', { status: 200 });
    const proxy = createResponseProxy(raw, 201);
    expect(proxy.status).to.equal(201);
  });

  it('preserves original status when no patch', () => {
    const raw = new Response('', { status: 200 });
    const proxy = createResponseProxy(raw);
    expect(proxy.status).to.equal(200);
  });
});
