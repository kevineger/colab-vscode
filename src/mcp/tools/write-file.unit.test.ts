/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { ServerConnection } from '@jupyterlab/services';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../connection';
import { ContentsManagerFactory } from '../factories';
import { handleWriteFile } from './write-file';

describe('handleWriteFile', () => {
  let resolverStub: sinon.SinonStubbedInstance<ConnectionResolver>;
  let contentsManagerStub: {
    get: sinon.SinonStub;
    save: sinon.SinonStub;
  };
  let factory: ContentsManagerFactory;

  beforeEach(() => {
    resolverStub = sinon.createStubInstance(ConnectionResolver);
    resolverStub.resolve.resolves({
      endpoint: 'abc123',
      settings: ServerConnection.makeSettings({
        baseUrl: 'https://abc123-proxy.googleusercontent.com/',
      }),
    });

    contentsManagerStub = {
      get: sinon.stub(),
      save: sinon.stub().resolves({}),
    };
    factory = () => contentsManagerStub;
  });

  afterEach(() => {
    sinon.restore();
  });

  it('calls save with the correct path and content', async () => {
    await handleWriteFile(
      { path: 'hello.txt', content: 'hello world' },
      resolverStub,
      factory,
    );

    expect(contentsManagerStub.save.calledOnce).to.be.true;
    const [path, options] = contentsManagerStub.save.firstCall.args as [
      string,
      { content: string; type: string; format: string },
    ];
    expect(path).to.equal('hello.txt');
    expect(options.content).to.equal('hello world');
    expect(options.type).to.equal('file');
    expect(options.format).to.equal('text');
  });

  it('returns success message with file path', async () => {
    const result = await handleWriteFile(
      { path: 'data/output.csv', content: 'a,b,c' },
      resolverStub,
      factory,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    expect(result.content[0].text).to.equal(
      'Successfully wrote file: data/output.csv',
    );
  });
});
