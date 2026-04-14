/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { KernelMessage, ServerConnection } from '@jupyterlab/services';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../connection';
import {
  handleExecuteHeadless,
  SessionManagerFactory,
} from './execute-headless';

describe('handleExecuteHeadless', () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;
  let sessionManagerStub: {
    startNew: sinon.SinonStub;
  };
  let sessionStub: {
    kernel: {
      requestExecute: sinon.SinonStub;
    };
    shutdown: sinon.SinonStub;
  };
  let factory: SessionManagerFactory;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
    resolverStub.resolve.resolves({
      endpoint: 'abc123',
      settings: ServerConnection.makeSettings({
        baseUrl: 'https://abc123-proxy.googleusercontent.com/',
      }),
    });

    sessionStub = {
      kernel: {
        requestExecute: sinon.stub(),
      },
      shutdown: sinon.stub().resolves(),
    };

    sessionManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };

    factory = () => sessionManagerStub;
  });

  afterEach(() => {
    sinon.restore();
  });

  it('throws when resolver rejects (no active runtime)', async () => {
    resolverStub.resolve.rejects(
      new Error(
        'No active Colab runtime found. ' +
          'Use colab_assign_server to provision one first.',
      ),
    );

    try {
      await handleExecuteHeadless({ code: 'print("hi")' }, resolverStub);
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('No active Colab runtime found');
    }
  });

  it('throws when session has no kernel', async () => {
    sessionManagerStub.startNew.resolves({
      kernel: null,
      shutdown: sinon.stub().resolves(),
    });

    try {
      await handleExecuteHeadless(
        { code: 'print("hi")' },
        resolverStub,
        factory,
      );
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('Failed to start kernel');
    }
  });

  it('collects stream output from IOPub', async () => {
    let iopubHandler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined;

    const fakePromise = new Promise<void>((resolve) => {
      sessionStub.kernel.requestExecute.callsFake(() => {
        const future = {
          get onIOPub() {
            return iopubHandler;
          },
          set onIOPub(
            handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
          ) {
            iopubHandler = handler;
            // Simulate messages after handler is attached
            if (handler) {
              handler({
                header: { msg_type: 'stream' },
                content: { text: 'hello world' },
              } as unknown as KernelMessage.IIOPubMessage);
            }
          },
          done: Promise.resolve().then(() => {
            resolve();
          }),
        };
        return future;
      });
    });

    const result = await handleExecuteHeadless(
      { code: 'print("hello world")' },
      resolverStub,
      factory,
    );

    await fakePromise;
    expect(result.content).to.have.length(1);
    expect(result.content[0].text).to.equal('hello world');
    expect(sessionStub.shutdown.calledOnce).to.be.true;
  });

  it('collects execute result output from IOPub', async () => {
    sessionStub.kernel.requestExecute.callsFake(() => {
      const future = {
        set onIOPub(
          handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
        ) {
          if (handler) {
            handler({
              header: { msg_type: 'execute_result' },
              content: { data: { 'text/plain': '42' } },
            } as unknown as KernelMessage.IIOPubMessage);
          }
        },
        done: Promise.resolve(),
      };
      return future;
    });

    const result = await handleExecuteHeadless(
      { code: '21 * 2' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal('42');
  });

  it('collects display data output from IOPub', async () => {
    sessionStub.kernel.requestExecute.callsFake(() => {
      const future = {
        set onIOPub(
          handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
        ) {
          if (handler) {
            handler({
              header: { msg_type: 'display_data' },
              content: { data: { 'text/plain': 'displayed' } },
            } as unknown as KernelMessage.IIOPubMessage);
          }
        },
        done: Promise.resolve(),
      };
      return future;
    });

    const result = await handleExecuteHeadless(
      { code: 'display("data")' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal('displayed');
  });

  it('collects error output from IOPub', async () => {
    sessionStub.kernel.requestExecute.callsFake(() => {
      const future = {
        set onIOPub(
          handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
        ) {
          if (handler) {
            handler({
              header: { msg_type: 'error' },
              content: {
                ename: 'ValueError',
                evalue: 'bad value',
                traceback: ['line 1', 'line 2'],
              },
            } as unknown as KernelMessage.IIOPubMessage);
          }
        },
        done: Promise.resolve(),
      };
      return future;
    });

    const result = await handleExecuteHeadless(
      { code: 'raise ValueError("bad value")' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal(
      'ValueError: bad value\nline 1\nline 2',
    );
  });

  it('joins multiple outputs with newlines', async () => {
    sessionStub.kernel.requestExecute.callsFake(() => {
      const future = {
        set onIOPub(
          handler: ((msg: KernelMessage.IIOPubMessage) => void) | undefined,
        ) {
          if (handler) {
            handler({
              header: { msg_type: 'stream' },
              content: { text: 'line 1' },
            } as unknown as KernelMessage.IIOPubMessage);
            handler({
              header: { msg_type: 'stream' },
              content: { text: 'line 2' },
            } as unknown as KernelMessage.IIOPubMessage);
          }
        },
        done: Promise.resolve(),
      };
      return future;
    });

    const result = await handleExecuteHeadless(
      { code: 'print("line 1"); print("line 2")' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal('line 1\nline 2');
  });

  it('starts session with correct parameters', async () => {
    sessionStub.kernel.requestExecute.callsFake(() => ({
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      set onIOPub(_: unknown) {},
      done: Promise.resolve(),
    }));

    await handleExecuteHeadless({ code: 'pass' }, resolverStub, factory);

    expect(sessionManagerStub.startNew.calledOnce).to.be.true;
    const opts = sessionManagerStub.startNew.firstCall.args[0] as {
      name: string;
      type: string;
      kernel: { name: string };
    };
    expect(opts.name).to.equal('Agent Execution');
    expect(opts.type).to.equal('notebook');
    expect(opts.kernel.name).to.equal('python3');
  });
});
