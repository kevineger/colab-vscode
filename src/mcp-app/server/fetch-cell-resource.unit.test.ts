/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { handleFetchCellResource } from './fetch-cell-resource';
import { ResourceStash } from './resource-stash';

describe('handleFetchCellResource', () => {
  it('returns the stashed resource data', () => {
    const stash = new ResourceStash();
    const id = stash.stash('image/png', 'base64data');
    const result = handleFetchCellResource({ resource_id: id }, stash);
    expect(result.isError).to.be.undefined;
    const parsed = JSON.parse(result.content[0].text) as {
      mime: string;
      data: string;
    };
    expect(parsed.mime).to.equal('image/png');
    expect(parsed.data).to.equal('base64data');
  });

  it('returns isError when resource is not found', () => {
    const stash = new ResourceStash();
    const result = handleFetchCellResource(
      { resource_id: 'nonexistent' },
      stash,
    );
    expect(result.isError).to.be.true;
    expect(result.content[0].text).to.include('not found');
  });
});
