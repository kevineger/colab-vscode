/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import * as sinon from 'sinon';
import { JupyterConnectionManager } from '../../jupyter/contents/sessions';
import { readFileOperation, writeFileOperation } from './file-operations';

describe('file-operations', () => {
  let jupyterConnectionsStub: sinon.SinonStubbedInstance<JupyterConnectionManager>;

  beforeEach(() => {
    jupyterConnectionsStub = sinon.createStubInstance(JupyterConnectionManager);
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('readFileOperation', () => {
    it('returns content if path is a file', async () => {
      const contentsApiStub = {
        get: sinon.stub().resolves({
          type: 'file',
          content: 'file contents',
        }),
      };
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
      jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */

      const result = await readFileOperation(
        jupyterConnectionsStub,
        'https://test.com',
        '/path/to/file.txt',
      );

      expect(
        jupyterConnectionsStub.getOrCreate.calledOnceWith('https://test.com'),
      ).to.be.true;
      expect(
        contentsApiStub.get.calledOnceWith({
          path: '/path/to/file.txt',
          content: 1,
        }),
      ).to.be.true;
      expect(result).to.equal('file contents');
    });

    it('returns content if path is a notebook', async () => {
      const contentsApiStub = {
        get: sinon.stub().resolves({
          type: 'notebook',
          content: 'notebook contents',
        }),
      };
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
      jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */

      const result = await readFileOperation(
        jupyterConnectionsStub,
        'https://test.com',
        '/path/to/notebook.ipynb',
      );

      expect(result).to.equal('notebook contents');
    });

    it('throws error if path is not a file or notebook', async () => {
      const contentsApiStub = {
        get: sinon.stub().resolves({
          type: 'directory',
          content: [],
        }),
      };
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
      jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */

      try {
        await readFileOperation(
          jupyterConnectionsStub,
          'https://test.com',
          '/path/to/directory',
        );
        expect.fail('Should have thrown an error');
      } catch (e) {
        expect((e as Error).message).to.contain('is not a file');
      }
    });
  });

  describe('writeFileOperation', () => {
    it('writes content to path', async () => {
      const contentsApiStub = {
        save: sinon.stub().resolves(),
      };
      /* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
      jupyterConnectionsStub.getOrCreate.resolves(contentsApiStub as any);
      /* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */

      await writeFileOperation(
        jupyterConnectionsStub,
        'https://test.com',
        '/path/to/file.txt',
        'file contents',
      );

      expect(
        jupyterConnectionsStub.getOrCreate.calledOnceWith('https://test.com'),
      ).to.be.true;
      expect(
        contentsApiStub.save.calledOnceWith({
          path: '/path/to/file.txt',
          model: {
            type: 'file',
            format: 'text',
            content: 'file contents',
          },
        }),
      ).to.be.true;
    });
  });
});
