/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { KernelMessage } from '@jupyterlab/services';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { CellHistory } from './cell-history';
import { handleDisplayCell } from './display-cell';
import { KernelSession } from './kernel-session';
import { ResourceStash } from './resource-stash';
import { SessionState } from './session-state';
import { RESOURCE_MARKER } from './types';

describe('handleDisplayCell', () => {
  let kernelSessionStub: sinon.SinonStubbedInstance<KernelSession>;
  let state: SessionState;

  beforeEach(() => {
    kernelSessionStub = sinon.createStubInstance(KernelSession);
    state = {
      cells: new CellHistory(),
      resources: new ResourceStash(),
      kernel: kernelSessionStub,
    };
  });

  afterEach(() => {
    sinon.restore();
  });

  function setupIOPub(messages: KernelMessage.IIOPubMessage[]): void {
    kernelSessionStub.execute.callsFake(
      (
        _code: string,
        onIOPub: (msg: KernelMessage.IIOPubMessage) => void,
      ): Promise<void> => {
        for (const msg of messages) {
          onIOPub(msg);
        }
        return Promise.resolve();
      },
    );
  }

  it('returns both content and structuredContent', async () => {
    setupIOPub([
      {
        header: { msg_type: 'stream' },
        content: { name: 'stdout', text: 'hello' },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);

    const result = await handleDisplayCell({ code: 'print("hello")' }, state);

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    expect(result.content[0].text).to.include('hello');

    expect(result.structuredContent).to.not.be.undefined;
    const structured = result.structuredContent;
    expect(structured.code).to.equal('print("hello")');
    expect(structured.cellOutput.outputs).to.have.length(1);
    expect(structured.cellOutput.outputs[0].output_type).to.equal('stream');
  });

  it('captures stream outputs', async () => {
    setupIOPub([
      {
        header: { msg_type: 'stream' },
        content: { name: 'stdout', text: 'line 1\n' },
      } as unknown as KernelMessage.IIOPubMessage,
      {
        header: { msg_type: 'stream' },
        content: { name: 'stderr', text: 'warning\n' },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'code' }, state);
    const structured = result.structuredContent;
    expect(structured.cellOutput.outputs).to.have.length(2);
    expect(structured.cellOutput.outputs[0].name).to.equal('stdout');
    expect(structured.cellOutput.outputs[1].name).to.equal('stderr');
  });

  it('captures display_data with full MIME bundle', async () => {
    setupIOPub([
      {
        header: { msg_type: 'display_data' },
        content: {
          data: { 'text/plain': '<Figure>', 'image/png': 'smallbase64' },
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'plt.show()' }, state);
    const output = result.structuredContent.cellOutput.outputs[0];
    expect(output.output_type).to.equal('display_data');
    expect(output.data!['text/plain']).to.equal('<Figure>');
    expect(output.data!['image/png']).to.equal('smallbase64');
  });

  it('captures error outputs', async () => {
    setupIOPub([
      {
        header: { msg_type: 'error' },
        content: {
          ename: 'ValueError',
          evalue: 'bad value',
          traceback: [
            '\u001b[0;31mValueError\u001b[0m: bad value',
            '  File "<stdin>", line 1',
          ],
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell(
      { code: 'raise ValueError("bad value")' },
      state,
    );
    const structured = result.structuredContent;
    expect(structured.cellOutput.status).to.equal('error');
    const output = structured.cellOutput.outputs[0];
    expect(output.output_type).to.equal('error');
    expect(output.ename).to.equal('ValueError');
    expect(result.content[0].text).to.include('ValueError');
  });

  it('compacts large image data into resource markers', async () => {
    const largeBase64 = 'x'.repeat(3000);
    setupIOPub([
      {
        header: { msg_type: 'display_data' },
        content: {
          data: { 'text/plain': '<Figure>', 'image/png': largeBase64 },
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'plt.show()' }, state);
    const pngValue = result.structuredContent.cellOutput.outputs[0].data![
      'image/png'
    ] as string;
    expect(pngValue).to.match(new RegExp(`^${RESOURCE_MARKER}`));
    const resourceId = pngValue.replace(RESOURCE_MARKER, '');
    expect(state.resources.fetch(resourceId)!.data).to.equal(largeBase64);
  });

  it('records the cell in history with full (pre-compaction) outputs', async () => {
    const largeBase64 = 'z'.repeat(3000);
    setupIOPub([
      {
        header: { msg_type: 'display_data' },
        content: {
          data: { 'image/png': largeBase64, 'text/plain': '<Figure>' },
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    await handleDisplayCell({ code: 'plt.show()' }, state);
    expect(state.cells.size()).to.equal(1);
    const cell = state.cells.getCells()[0];
    expect(cell.code).to.equal('plt.show()');
    expect(cell.output.outputs[0].data!['image/png']).to.equal(largeBase64);
  });

  it('returns a cellId in structuredContent', async () => {
    setupIOPub([
      {
        header: { msg_type: 'stream' },
        content: { name: 'stdout', text: 'hi' },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'print("hi")' }, state);
    const structured = result.structuredContent;
    expect(structured.cellId).to.be.a('string');
    expect(state.cells.getCellById(structured.cellId)).to.not.be.undefined;
  });

  it('delegates execution to the persistent kernel session', async () => {
    setupIOPub([]);
    await handleDisplayCell({ code: 'x = 42' }, state);
    expect(kernelSessionStub.execute.calledOnce).to.be.true;
    expect(kernelSessionStub.execute.firstCall.args[0]).to.equal('x = 42');
  });

  it('LLM text content includes [Image output] for images', async () => {
    setupIOPub([
      {
        header: { msg_type: 'display_data' },
        content: {
          data: {
            'text/plain': '<Figure size 640x480>',
            'image/png': 'smallpng',
          },
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'plt.show()' }, state);
    expect(result.content[0].text).to.not.include('smallpng');
    expect(result.content[0].text).to.include('[Image output]');
  });

  it('captures execution count from execute_input messages', async () => {
    setupIOPub([
      {
        header: { msg_type: 'execute_input' },
        content: { code: 'plt.show()', execution_count: 7 },
      } as unknown as KernelMessage.IIOPubMessage,
      {
        header: { msg_type: 'display_data' },
        content: {
          data: { 'text/plain': '<Figure>', 'image/png': 'data' },
        },
      } as unknown as KernelMessage.IIOPubMessage,
    ]);
    const result = await handleDisplayCell({ code: 'plt.show()' }, state);
    expect(result.structuredContent.cellOutput.executionCount).to.equal(7);
  });
});
