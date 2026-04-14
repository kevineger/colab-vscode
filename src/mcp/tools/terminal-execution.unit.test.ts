/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ServerConnection, Terminal } from '@jupyterlab/services';
import { Signal } from '@lumino/signaling';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../connection';
import {
  handleTerminalExecution,
  TerminalManagerFactory,
} from './terminal-execution';

describe('handleTerminalExecution', () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;
  let terminalManagerStub: {
    startNew: sinon.SinonStub;
  };
  let factory: TerminalManagerFactory;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
    resolverStub.resolve.resolves({
      endpoint: 'abc123',
      settings: ServerConnection.makeSettings({
        baseUrl: 'https://abc123-proxy.googleusercontent.com/',
      }),
    });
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
      await handleTerminalExecution({ command: 'ls' }, resolverStub);
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('No active Colab runtime found');
    }
  });

  it('throws when terminal session fails to start', async () => {
    terminalManagerStub = {
      startNew: sinon.stub().rejects(new Error('connection refused')),
    };
    factory = () => terminalManagerStub;

    try {
      await handleTerminalExecution({ command: 'ls' }, resolverStub, factory);
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain(
        'Failed to start terminal session',
      );
      expect((e as Error).message).to.contain('connection refused');
    }
  });

  it('sends command with start and end markers', async () => {
    const messageSignal = new Signal<
      Terminal.ITerminalConnection,
      Terminal.IMessage
    >({} as Terminal.ITerminalConnection);
    const sendStub = sinon.stub();
    const shutdownStub = sinon.stub().resolves();

    const sessionStub = {
      messageReceived: messageSignal,
      send: sendStub,
      shutdown: shutdownStub,
    };

    terminalManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };
    factory = () => terminalManagerStub;

    // We need to capture what gets sent and use it to simulate response
    sendStub.callsFake((msg: Terminal.IMessage) => {
      const stdinContent = msg.content?.[0];
      if (typeof stdinContent === 'string') {
        // Extract the markers from the sent command.
        // Format: echo "s1""s2" ; (cmd) ; echo "e1""e2"\n
        const uuidPattern =
          /echo "([^"]+)""([^"]+)" ; \(.*\) ; echo "([^"]+)""([^"]+)"/;
        const match = uuidPattern.exec(stdinContent);
        if (match) {
          const startMarker = match[1] + match[2];
          const endMarker = match[3] + match[4];
          // Simulate terminal output
          setTimeout(() => {
            messageSignal.emit({
              type: 'stdout',
              content: [`${startMarker}command output here${endMarker}`],
            });
          }, 0);
        }
      }
    });

    const result = await handleTerminalExecution(
      { command: 'echo hello' },
      resolverStub,
      factory,
    );

    expect(sendStub.calledOnce).to.be.true;
    const sentMsg = sendStub.firstCall.args[0] as Terminal.IMessage;
    expect(sentMsg.type).to.equal('stdin');
    expect(result.content).to.have.length(1);
    expect(result.content[0].text).to.equal('command output here');
    expect(shutdownStub.calledOnce).to.be.true;
  });

  it('strips ANSI escape codes from output', async () => {
    const messageSignal = new Signal<
      Terminal.ITerminalConnection,
      Terminal.IMessage
    >({} as Terminal.ITerminalConnection);
    const sendStub = sinon.stub();
    const shutdownStub = sinon.stub().resolves();

    const sessionStub = {
      messageReceived: messageSignal,
      send: sendStub,
      shutdown: shutdownStub,
    };

    terminalManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };
    factory = () => terminalManagerStub;

    sendStub.callsFake((msg: Terminal.IMessage) => {
      const stdinContent = msg.content?.[0];
      if (typeof stdinContent === 'string') {
        const uuidPattern =
          /echo "([^"]+)""([^"]+)" ; \(.*\) ; echo "([^"]+)""([^"]+)"/;
        const match = uuidPattern.exec(stdinContent);
        if (match) {
          const startMarker = match[1] + match[2];
          const endMarker = match[3] + match[4];
          setTimeout(() => {
            messageSignal.emit({
              type: 'stdout',
              content: [`${startMarker}\x1B[31mred text\x1B[0m${endMarker}`],
            });
          }, 0);
        }
      }
    });

    const result = await handleTerminalExecution(
      { command: 'ls --color' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal('red text');
  });

  it('collects output across multiple messages', async () => {
    const messageSignal = new Signal<
      Terminal.ITerminalConnection,
      Terminal.IMessage
    >({} as Terminal.ITerminalConnection);
    const sendStub = sinon.stub();
    const shutdownStub = sinon.stub().resolves();

    const sessionStub = {
      messageReceived: messageSignal,
      send: sendStub,
      shutdown: shutdownStub,
    };

    terminalManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };
    factory = () => terminalManagerStub;

    sendStub.callsFake((msg: Terminal.IMessage) => {
      const stdinContent = msg.content?.[0];
      if (typeof stdinContent === 'string') {
        const uuidPattern =
          /echo "([^"]+)""([^"]+)" ; \(.*\) ; echo "([^"]+)""([^"]+)"/;
        const match = uuidPattern.exec(stdinContent);
        if (match) {
          const startMarker = match[1] + match[2];
          const endMarker = match[3] + match[4];
          // Emit in multiple chunks
          setTimeout(() => {
            messageSignal.emit({
              type: 'stdout',
              content: [`${startMarker}first `],
            });
            messageSignal.emit({
              type: 'stdout',
              content: [`second${endMarker}`],
            });
          }, 0);
        }
      }
    });

    const result = await handleTerminalExecution(
      { command: 'long output' },
      resolverStub,
      factory,
    );

    expect(result.content[0].text).to.equal('first second');
  });

  it('times out after configured duration', async () => {
    const clock = sinon.useFakeTimers({
      shouldAdvanceTime: false,
    });

    const messageSignal = new Signal<
      Terminal.ITerminalConnection,
      Terminal.IMessage
    >({} as Terminal.ITerminalConnection);
    const sendStub = sinon.stub();
    const shutdownStub = sinon.stub().resolves();

    const sessionStub = {
      messageReceived: messageSignal,
      send: sendStub,
      shutdown: shutdownStub,
    };

    terminalManagerStub = {
      startNew: sinon.stub().resolves(sessionStub),
    };
    factory = () => terminalManagerStub;

    // Don't emit any end marker - the promise should time out
    const resultPromise = handleTerminalExecution(
      { command: 'sleep 999' },
      resolverStub,
      factory,
    );

    // Use tickAsync to process microtasks (promise resolutions)
    // alongside the timer advancement.
    await clock.tickAsync(60001);

    try {
      await resultPromise;
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('timed out');
    } finally {
      clock.restore();
    }
  });
});
