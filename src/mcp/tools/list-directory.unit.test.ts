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
import { handleListDirectory } from './list-directory';

describe('handleListDirectory', () => {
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

  it('returns directory entries as JSON array', async () => {
    contentsManagerStub.get.resolves({
      type: 'directory',
      content: [
        {
          name: 'file1.txt',
          type: 'file',
          size: 1024,
          last_modified: '2026-01-01T00:00:00Z',
        },
        {
          name: 'subdir',
          type: 'directory',
          size: 0,
          last_modified: '2026-02-01T00:00:00Z',
        },
        {
          name: 'notebook.ipynb',
          type: 'notebook',
          size: 2048,
          last_modified: '2026-03-01T00:00:00Z',
        },
      ],
      name: '',
      path: '',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: '',
      format: 'json',
    } as Contents.IModel);

    const result = await handleListDirectory(
      { path: '' },
      resolverStub,
      factory,
    );

    expect(result.content).to.have.length(1);
    expect(result.content[0].type).to.equal('text');

    const entries = JSON.parse(result.content[0].text) as {
      name: string;
      type: string;
      size: number;
      lastModified: string;
    }[];

    expect(entries).to.have.length(3);
    expect(entries[0]).to.deep.equal({
      name: 'file1.txt',
      type: 'file',
      size: 1024,
      lastModified: '2026-01-01T00:00:00Z',
    });
    expect(entries[1]).to.deep.equal({
      name: 'subdir',
      type: 'directory',
      size: 0,
      lastModified: '2026-02-01T00:00:00Z',
    });
    expect(entries[2]).to.deep.equal({
      name: 'notebook.ipynb',
      type: 'notebook',
      size: 2048,
      lastModified: '2026-03-01T00:00:00Z',
    });
  });

  it('throws when path is not a directory', async () => {
    contentsManagerStub.get.resolves({
      type: 'file',
      content: 'some content',
      name: 'file.txt',
      path: 'file.txt',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: 'text/plain',
      format: 'text',
    } as Contents.IModel);

    try {
      await handleListDirectory({ path: 'file.txt' }, resolverStub, factory);
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).to.contain('not a directory');
    }
  });

  it('handles empty directory', async () => {
    contentsManagerStub.get.resolves({
      type: 'directory',
      content: [],
      name: 'empty',
      path: 'empty',
      writable: true,
      created: '2026-01-01T00:00:00Z',
      last_modified: '2026-01-01T00:00:00Z',
      mimetype: '',
      format: 'json',
    } as Contents.IModel);

    const result = await handleListDirectory(
      { path: 'empty' },
      resolverStub,
      factory,
    );
    const entries = JSON.parse(result.content[0].text) as unknown[];

    expect(entries).to.be.empty;
  });
});
