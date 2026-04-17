/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Contents, ServerConnection } from '@jupyterlab/services';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { ConnectionResolver } from '../connection';
import { ContentsManagerFactory } from '../factories';
import { handleReadFile } from './read-file';

describe('handleReadFile', () => {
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
      save: sinon.stub(),
    };
    factory = () => contentsManagerStub;
  });

  afterEach(() => {
    sinon.restore();
  });

  it('returns file content as text', async () => {
    contentsManagerStub.get.resolves({
      type: 'file',
      content: 'hello world',
      name: 'test.txt',
      path: 'test.txt',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: 'text/plain',
      format: 'text',
    } as Contents.IModel);

    const result = await handleReadFile(
      { path: 'test.txt' },
      resolverStub,
      factory,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    expect(result.content[0].text).to.equal('hello world');
  });

  it('returns notebook content as JSON', async () => {
    const notebookContent = {
      cells: [{ cell_type: 'code', source: 'print("hi")' }],
    };
    contentsManagerStub.get.resolves({
      type: 'notebook',
      content: notebookContent,
      name: 'notebook.ipynb',
      path: 'notebook.ipynb',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: '',
      format: 'json',
    } as Contents.IModel);

    const result = await handleReadFile(
      { path: 'notebook.ipynb' },
      resolverStub,
      factory,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');
    const parsed = JSON.parse(result.content[0].text) as {
      cells: { cell_type: string }[];
    };
    expect(parsed.cells).to.have.length(1);
  });

  it('throws when path is a directory', async () => {
    contentsManagerStub.get.resolves({
      type: 'directory',
      content: [],
      name: 'my-dir',
      path: 'my-dir',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: '',
      format: 'json',
    } as Contents.IModel);

    try {
      await handleReadFile({ path: 'my-dir' }, resolverStub, factory);
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('not a file');
    }
  });

  it('passes content: true to contentsManager.get', async () => {
    contentsManagerStub.get.resolves({
      type: 'file',
      content: 'data',
      name: 'f.txt',
      path: 'f.txt',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: 'text/plain',
      format: 'text',
    } as Contents.IModel);

    await handleReadFile({ path: 'f.txt' }, resolverStub, factory);

    expect(contentsManagerStub.get.calledOnce).to.be.true;
    const [path, options] = contentsManagerStub.get.firstCall.args as [
      string,
      Contents.IFetchOptions,
    ];
    expect(path).to.equal('f.txt');
    expect(options.content).to.be.true;
  });
});
