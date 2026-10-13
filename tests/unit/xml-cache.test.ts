import { describe, expect, it, vi } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
vi.stubGlobal('DOMParser', DOMParser);
const { cloneSourceDocument, derived, isReadOnlyDocument, originDocument, readSourceDocument } = await import('../../app/frontend/music/xml-cache');

describe('read-only MusicXML cache', () => {
  it('clones namespaced MusicXML without changing the shared revision or losing non-element nodes', () => {
    const source = '<?xml version="1.0"?><!DOCTYPE score-partwise><score-partwise xmlns="urn:musicxml" xmlns:p="urn:playtab" p:id="score"><!--retain--><part id="P1"><measure number="1"><direction><![CDATA[Verse & chorus]]></direction></measure></part></score-partwise>';
    const original = readSourceDocument(source);
    const copy = cloneSourceDocument(original);
    expect(originDocument(copy)).toBe(original);
    expect(Array.from(copy.childNodes).find(node => node.nodeType === 10)?.nodeName).toBe('score-partwise');
    expect(copy.documentElement.namespaceURI).toBe('urn:musicxml');
    expect(copy.documentElement.getAttributeNS('urn:playtab', 'id')).toBe('score');
    expect(copy.documentElement.firstChild?.nodeType).toBe(8);
    const direction = copy.getElementsByTagName('direction')[0];
    expect(direction.firstChild?.nodeType).toBe(4);
    expect(direction.parentNode?.nodeName).toBe('measure');
    direction.textContent = 'Edited verse';
    copy.documentElement.setAttributeNS('urn:playtab', 'p:id', 'copy');
    expect(original.getElementsByTagName('direction')[0].textContent).toBe('Verse & chorus');
    expect(original.documentElement.getAttributeNS('urn:playtab', 'id')).toBe('score');
    expect(isReadOnlyDocument(copy)).toBe(false);
  });

  it('shares one parse per source, evicts the least recently used, and memoizes only shared documents', () => {
    const first = readSourceDocument('<score-partwise id="0"/>');
    expect(readSourceDocument('<score-partwise id="0"/>')).toBe(first);
    expect(isReadOnlyDocument(first)).toBe(true);
    for (let index = 1; index <= 6; index++) readSourceDocument(`<score-partwise id="${index}"/>`);
    expect(readSourceDocument('<score-partwise id="0"/>')).not.toBe(first);
    const store = new WeakMap<Document, number>();
    const compute = vi.fn(() => 42);
    const shared = readSourceDocument('<score-partwise id="shared"/>');
    expect(derived(store, shared, compute)).toBe(42);
    expect(derived(store, shared, compute)).toBe(42);
    expect(compute).toHaveBeenCalledTimes(1);
    const fresh = new DOMParser().parseFromString('<score-partwise/>', 'application/xml') as unknown as Document;
    derived(store, fresh, compute); derived(store, fresh, compute);
    expect(compute).toHaveBeenCalledTimes(3);
    expect(isReadOnlyDocument(fresh)).toBe(false);
  });
});
