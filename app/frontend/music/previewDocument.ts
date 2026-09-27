// A MusicXML preview under a given title, and the preview of a stored
// imported score document.
import { readMusicXml, type MusicXmlPreview } from './musicxml';
import type { ImportedScoreDocument } from './score';
import type { SourceIdentityMap } from './source-identity';

export function withPreviewTitle(preview: MusicXmlPreview, title: string): MusicXmlPreview {
  return { ...preview, score: Object.assign(Object.create(Object.getPrototypeOf(preview.score)), preview.score, { title }) };
}

export function readImportedDocument(document: ImportedScoreDocument, sourceIdentity?: SourceIdentityMap) {
  return withPreviewTitle(readMusicXml(document.source, document.sourceName, document.sourceFormat,
    sourceIdentity ? { source: document.source, map: sourceIdentity } : undefined), document.title);
}
