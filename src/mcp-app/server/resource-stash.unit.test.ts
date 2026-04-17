/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect } from 'chai';
import { ResourceStash, compactOutputs } from './resource-stash';
import { OutputItem, RESOURCE_MARKER } from './types';

describe('ResourceStash', () => {
  let stash: ResourceStash;

  beforeEach(() => {
    stash = new ResourceStash();
  });

  it('stashes a resource and returns an ID', () => {
    const id = stash.stash('image/png', 'base64data');
    expect(id).to.be.a('string');
    expect(id.length).to.be.greaterThan(0);
  });

  it('fetches a stashed resource by ID', () => {
    const id = stash.stash('image/png', 'base64data');
    const resource = stash.fetch(id);
    expect(resource).to.not.be.undefined;
    expect(resource!.mime).to.equal('image/png');
    expect(resource!.data).to.equal('base64data');
  });

  it('returns undefined for unknown ID', () => {
    expect(stash.fetch('nonexistent')).to.be.undefined;
  });

  it('generates unique IDs for each stash call', () => {
    const id1 = stash.stash('image/png', 'data1');
    const id2 = stash.stash('image/png', 'data2');
    expect(id1).to.not.equal(id2);
  });

  it('evicts oldest entry when max size is reached', () => {
    const smallStash = new ResourceStash(3);
    const id1 = smallStash.stash('image/png', 'first');
    smallStash.stash('image/png', 'second');
    smallStash.stash('image/png', 'third');
    smallStash.stash('image/png', 'fourth');
    expect(smallStash.fetch(id1)).to.be.undefined;
  });

  it('garbage-collects expired entries', () => {
    const shortTtl = new ResourceStash(500, 50);
    const id = shortTtl.stash('image/png', 'data');
    expect(shortTtl.fetch(id)).to.not.be.undefined;
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        shortTtl.gc();
        expect(shortTtl.fetch(id)).to.be.undefined;
        resolve();
      }, 60);
    });
  });
});

describe('compactOutputs', () => {
  let stash: ResourceStash;

  beforeEach(() => {
    stash = new ResourceStash();
  });

  it('replaces large image data with a resource marker', () => {
    const largeBase64 = 'x'.repeat(3000);
    const outputs: OutputItem[] = [
      {
        output_type: 'display_data',
        data: { 'image/png': largeBase64, 'text/plain': '<Figure>' },
      },
    ];
    compactOutputs(outputs, stash);
    const pngValue = outputs[0].data!['image/png'] as string;
    expect(pngValue).to.match(new RegExp(`^${RESOURCE_MARKER}`));
    expect(outputs[0].data!['text/plain']).to.equal('<Figure>');
  });

  it('leaves small data untouched', () => {
    const outputs: OutputItem[] = [
      {
        output_type: 'display_data',
        data: { 'image/png': 'smalldata' },
      },
    ];
    compactOutputs(outputs, stash);
    expect(outputs[0].data!['image/png']).to.equal('smalldata');
  });

  it('skips outputs without data', () => {
    const outputs: OutputItem[] = [
      { output_type: 'stream', name: 'stdout', text: 'hello' },
    ];
    compactOutputs(outputs, stash);
    expect(outputs[0].text).to.equal('hello');
  });

  it('stashed data is retrievable from the stash', () => {
    const largeBase64 = 'y'.repeat(3000);
    const outputs: OutputItem[] = [
      {
        output_type: 'execute_result',
        data: { 'image/png': largeBase64 },
      },
    ];
    compactOutputs(outputs, stash);
    const marker = outputs[0].data!['image/png'] as string;
    const id = marker.replace(RESOURCE_MARKER, '');
    const resource = stash.fetch(id);
    expect(resource).to.not.be.undefined;
    expect(resource!.data).to.equal(largeBase64);
    expect(resource!.mime).to.equal('image/png');
  });
});
