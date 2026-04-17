/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { KernelMessage, ServerConnection } from '@jupyterlab/services';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../../mcp/connection';
import { SessionManagerFactory } from '../../mcp/factories';
import { KernelSession } from './kernel-session';

describe('KernelSession', () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;
  let sessionManagerStub: { startNew: sinon.SinonStub };
  let kernelStub: { requestExecute: sinon.SinonStub };
  let sessionStub: {
    kernel: typeof kernelStub;
    shutdown: sinon.SinonStub;
  };
  let factory: SessionManagerFactory;
  let kernelSession: KernelSession;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
    resolverStub.resolve.resolves({
      endpoint: 'abc123',
      settings: ServerConnection.makeSettings({
        baseUrl: 'https://abc123-proxy.googleusercontent.com/',
      }),
    });

    kernelStub = { requestExecute: sinon.stub() };
    sessionStub = {
      kernel: kernelStub,
      shutdown: sinon.stub().resolves(),
    };
    sessionManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };
    factory = () => sessionManagerStub;
    kernelSession = new KernelSession(resolverStub, factory);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('starts a session on first execute call', async () => {
    kernelStub.requestExecute.returns({
      set onIOPub(_: unknown) {},
      done: Promise.resolve(),
    });

    await kernelSession.execute('x = 1', () => {});

    expect(sessionManagerStub.startNew.calledOnce).to.be.true;
  });

  it('reuses the same session for subsequent calls', async () => {
    kernelStub.requestExecute.returns({
      set onIOPub(_: unknown) {},
      done: Promise.resolve(),
    });

    await kernelSession.execute('x = 1', () => {});
    await kernelSession.execute('x = 2', () => {});

    expect(sessionManagerStub.startNew.calledOnce).to.be.true;
  });

  it('delivers IOPub messages to the callback', async () => {
    const streamMsg = {
      header: { msg_type: 'stream' },
      content: { name: 'stdout', text: 'hello' },
    } as unknown as KernelMessage.IIOPubMessage;

    kernelStub.requestExecute.callsFake(() => ({
      set onIOPub(
        handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
      ) {
        if (handler) handler(streamMsg);
      },
      done: Promise.resolve(),
    }));

    const messages: KernelMessage.IIOPubMessage[] = [];
    await kernelSession.execute('print("hello")', (msg) => {
      messages.push(msg);
    });

    expect(messages).to.have.length(1);
    expect(messages[0]).to.equal(streamMsg);
  });

  it('throws when kernel fails to start', async () => {
    sessionManagerStub.startNew.resolves({
      kernel: null,
      shutdown: sinon.stub().resolves(),
    });

    try {
      await kernelSession.execute('x = 1', () => {});
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.include('Failed to start kernel');
    }
  });

  it('retries session creation after a failure', async () => {
    sessionManagerStub.startNew
      .onFirstCall()
      .rejects(new Error('Connection refused'));

    // First call should fail.
    try {
      await kernelSession.execute('x = 1', () => {});
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.include('Connection refused');
    }

    // Subsequent call should retry (not perpetually fail).
    sessionManagerStub.startNew.onSecondCall().resolves(sessionStub);
    kernelStub.requestExecute.returns({
      set onIOPub(_: unknown) {},
      done: Promise.resolve(),
    });

    await kernelSession.execute('x = 2', () => {});
    expect(sessionManagerStub.startNew.calledTwice).to.be.true;
  });

  it('creates a new session with the correct name', async () => {
    kernelStub.requestExecute.returns({
      set onIOPub(_: unknown) {},
      done: Promise.resolve(),
    });

    await kernelSession.execute('x = 1', () => {});

    const opts = sessionManagerStub.startNew.firstCall.args[0] as {
      name: string;
      kernel: { name: string };
    };
    expect(opts.name).to.equal('MCP Session');
    expect(opts.kernel.name).to.equal('python3');
  });
});
