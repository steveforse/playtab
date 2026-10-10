// The open score's library session: saving (with revision conflicts and
// copies), the unsaved-work guard for leaving, discarding and reloading,
// and the library list. App owns the score itself and hands in how to load
// one; this hook owns what was last saved and whether that still matches.
import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { ApiError, apiRequest, type LibraryItem } from '../api';
import type { ScoreSelection } from '../Player';
import { withPreviewTitle, readImportedDocument } from '../music/previewDocument';
import { demo, isImportedScoreDocument, normalizeScore, validateStoredScore, type Score, type StoredScore } from '../music/score';
import type { MusicXmlPreview } from '../music/musicxml';
import { documentKey } from './history';
import { queryShown } from '../ui/shown';
import { scoreDisplayOf, type ScoreDisplay } from '../appearance';

export type SessionSnapshot = { document: StoredScore; original: string | null; diagnostics: string[]; id: number | null; revision: number | null };

type SessionInputs = {
  currentDocument: StoredScore;
  pendingFretRef: MutableRefObject<{ selection: ScoreSelection; value: string } | null>;
  source: string | null;
  warnings: string[];
  preview: MusicXmlPreview | null;
  score: Score;
  setPreview: Dispatch<SetStateAction<MusicXmlPreview | null>>;
  setScore: Dispatch<SetStateAction<Score>>;
  setMessage: (message: string) => void;
  setError: (error: string) => void;
  setHistoryRevision: Dispatch<SetStateAction<number>>;
  commitPendingFret: () => boolean;
  load: (next: Score, original: string | null, diagnostics?: string[], id?: number | null, revision?: number | null) => void;
  applyDisplay: (display: ScoreDisplay) => void;
  loadPreview: (next: MusicXmlPreview, diagnostics?: string[], id?: number | null, revision?: number | null, original?: string | null) => void;
  restoreSnapshot: (snapshot: SessionSnapshot) => void;
  onSignOut: () => void;
  openTab: (request: OpenRequest) => void;
};

export type OpenRequest =
  | { kind: 'score'; score: Score; original?: string | null; diagnostics?: string[] }
  | { kind: 'song'; id: number }
  | { kind: 'created'; source: string; title: string }
  | { kind: 'preview'; preview: MusicXmlPreview; diagnostics: string[] };

export function useScoreSession(inputs: SessionInputs) {
  const { currentDocument, pendingFretRef, source, warnings, preview, score } = inputs;
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const [dirty, setDirty] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [conflicted, setConflicted] = useState(false);
  const [failedCopyName, setFailedCopyName] = useState<string | null>(null);
  const [copyTitle, setCopyTitle] = useState('');
  const [copyOpen, setCopyOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [guardError, setGuardError] = useState('');
  const leaveAction = useRef<(() => void | Promise<void>) | null>(null);
  const leaveOpener = useRef<HTMLElement | null>(null);
  const discardAction = useRef<(() => void | Promise<void>) | null>(null);
  const savedBaseline = useRef<string | null>(null);
  const initialSnapshot = useRef<SessionSnapshot>({ document: demo, original: null, diagnostics: [], id: null, revision: null });
  const savedSnapshot = useRef<SessionSnapshot | null>(null);
  const session = useRef(0);
  const saveInFlight = useRef<number | null>(null);
  const saveSequence = useRef(0);
  const currentDocumentRef = useRef(currentDocument);
  currentDocumentRef.current = currentDocument;
  // The latest inputs, for callbacks that outlive the render that made them.
  const latest = useRef(inputs);
  latest.current = inputs;

  useEffect(() => { apiRequest('/api/songs').then(setLibrary).catch(e => latest.current.setError(e.message)); }, []);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (documentKey(currentDocumentRef.current) === (savedBaseline.current ?? documentKey(initialSnapshot.current.document)) && !pendingFretRef.current) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);

  // A newly loaded score starts a session: saved state follows its id.
  function beginSession(snapshot: SessionSnapshot, baseline: StoredScore) {
    session.current++;
    initialSnapshot.current = snapshot; savedSnapshot.current = snapshot.id === null ? null : snapshot;
    saveInFlight.current = null; setSaving(false); setSaveError(''); setConflicted(false); setFailedCopyName(null);
    savedBaseline.current = snapshot.id === null ? null : documentKey(baseline);
    setSavedId(snapshot.id); setSavedRevision(snapshot.revision); setDirty(snapshot.id === null);
  }
  function hasUnsavedWork() {
    return documentKey(currentDocumentRef.current) !== (savedBaseline.current ?? documentKey(initialSnapshot.current.document)) || pendingFretRef.current !== null || saveInFlight.current !== null;
  }
  function requestLeave(action: () => void | Promise<void>, opener: HTMLElement | null = document.activeElement as HTMLElement | null) {
    if (!hasUnsavedWork()) { void action(); return; }
    leaveAction.current = action;
    leaveOpener.current = opener;
    setGuardError(''); setLeaveOpen(true);
  }
  function cancelLeave() {
    setLeaveOpen(false); setGuardError(''); leaveAction.current = null;
    if (leaveOpener.current?.isConnected) requestAnimationFrame(() => leaveOpener.current?.focus({ preventScroll: true }));
  }
  function discardAndLeave() {
    const action = leaveAction.current;
    leaveAction.current = null; setLeaveOpen(false);
    if (action) void action();
  }
  function askDiscard(action: () => void | Promise<void>) {
    discardAction.current = action;
    setDiscardOpen(true);
  }
  async function confirmDiscard() {
    const action = discardAction.current;
    discardAction.current = null;
    setDiscardOpen(false);
    if (action) await action();
  }
  async function saveCurrent() {
    if (!latest.current.commitPendingFret()) return false;
    return save();
  }
  async function saveAndContinue() {
    setGuardError('');
    if (!latest.current.commitPendingFret()) {
      leaveAction.current = null; setLeaveOpen(false);
      requestAnimationFrame(() => queryShown<HTMLInputElement>('[aria-label="Fret"]')?.focus({ preventScroll: true }));
      return;
    }
    if (!hasUnsavedWork()) {
      const action = leaveAction.current;
      leaveAction.current = null; setLeaveOpen(false);
      if (action) await action();
      return;
    }
    const saved = await save();
    if (!saved) { setGuardError('Save failed. Your work is still here; retry or cancel.'); return; }
    if (hasUnsavedWork()) { setGuardError('More changes were made while saving. Save and continue again.'); return; }
    const action = leaveAction.current;
    leaveAction.current = null;
    setLeaveOpen(false);
    if (action) await action();
  }
  function openSong(id: number) {
    latest.current.openTab({ kind: 'song', id });
  }
  async function loadSong(id: number) {
    try {
      const song = await apiRequest(`/api/songs/${id}`);
      validateStoredScore(song.score);
      song.score = normalizeScore(song.score);
      const candidate = isImportedScoreDocument(song.score) ? readImportedDocument(song.score) : null;
      requestLeave(() => {
        latest.current.applyDisplay(scoreDisplayOf(song.score));
        if (candidate) latest.current.loadPreview(candidate, song.score.warnings, id, song.revision, song.source_text);
        else latest.current.load(song.score, song.source_text, song.source_text ? ['Imported from plaintext using equal-note rhythm. Original text is preserved with this score.'] : [], id, song.revision);
      });
    } catch (e) { latest.current.setError((e as Error).message); }
  }
  async function reloadSavedVersion() {
    if (savedId === null) return;
    try {
      const song = await apiRequest(`/api/songs/${savedId}`);
      validateStoredScore(song.score);
      song.score = normalizeScore(song.score);
      if (isImportedScoreDocument(song.score)) latest.current.restoreSnapshot({ document: song.score, original: song.source_text, diagnostics: song.score.warnings, id: savedId, revision: song.revision });
      else latest.current.restoreSnapshot({ document: song.score, original: song.source_text, diagnostics: song.source_text ? ['Imported from plaintext using equal-note rhythm. Original text is preserved with this score.'] : [], id: savedId, revision: song.revision });
    } catch (failure) { latest.current.setError((failure as Error).message); }
  }
  async function save(copyName?: string): Promise<boolean> {
    if (saveInFlight.current !== null) return false;
    const token = ++saveSequence.current;
    saveInFlight.current = token;
    const { setMessage, setPreview, setScore, setHistoryRevision } = latest.current;
    setSaving(true); setSaveError(''); setConflicted(false); setMessage(''); setFailedCopyName(null);
    const savingSession = session.current;
    const copy = copyName !== undefined;
    const id = savedId;
    const revision = savedRevision;
    try {
      const document = { ...currentDocumentRef.current, ...(copy ? { title: copyName } : {}) };
      const updating = id !== null && !copy;
      const item: LibraryItem = await apiRequest(updating ? `/api/songs/${id}` : '/api/songs', {
        method: updating ? 'PATCH' : 'POST',
        body: JSON.stringify({ score: document, source_text: source, ...(updating ? { revision } : {}) }),
      });
      if (savingSession !== session.current) return false;
      if (copy) {
        const renamed = { ...currentDocumentRef.current, title: copyName };
        currentDocumentRef.current = renamed;
        if (preview) setPreview(current => current ? withPreviewTitle(current, copyName) : current);
        else setScore(current => ({ ...current, title: copyName }));
      }
      savedBaseline.current = documentKey(document);
      setConflicted(false);
      savedSnapshot.current = { document, original: source, diagnostics: warnings, id: item.id, revision: item.revision ?? null };
      setHistoryRevision(value => value + 1);
      setSavedId(item.id); setSavedRevision(item.revision ?? null);
      setDirty(documentKey(currentDocumentRef.current) !== savedBaseline.current);
      setLibrary(items => updating ? items.map(existing => existing.id === item.id ? item : existing) : [item, ...items]);
      setMessage(copy ? 'Saved a copy to your library.' : updating ? 'Changes saved.' : 'Saved to your library.');
      return true;
    } catch (e) {
      if (savingSession === session.current) {
        setSaveError((e as Error).message); setFailedCopyName(copy ? copyName : null);
        if (e instanceof ApiError && e.status === 409) {
          setConflicted(true); setLeaveOpen(false); leaveAction.current = null; setConflictOpen(true);
        }
      }
      return false;
    } finally {
      if (saveInFlight.current === token) { saveInFlight.current = null; setSaving(false); }
    }
  }
  function openCopyDialog() {
    const name = (preview?.score.title ?? score.title).trim();
    setCopyTitle(`${name.slice(0, 153)} — copy`.slice(0, 160));
    setCopyOpen(true);
  }
  async function signOut() {
    latest.current.onSignOut();
    const response = await fetch('/session', {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '' },
    });
    if (!response.ok) throw new Error('Could not sign out.');
    window.location.assign('/session/new');
  }

  return {
    library, setLibrary, savedId, savedRevision, dirty, setDirty, saving, saveError, setSaveError, conflicted, failedCopyName,
    copyTitle, setCopyTitle, copyOpen, setCopyOpen, leaveOpen, setLeaveOpen, discardOpen, setDiscardOpen, conflictOpen, setConflictOpen,
    guardError, currentDocumentRef, session, savedBaseline, initialSnapshot, savedSnapshot,
    beginSession, hasUnsavedWork, requestLeave, cancelLeave, discardAndLeave, askDiscard, confirmDiscard, saveCurrent, saveAndContinue,
    openSong, loadSong, reloadSavedVersion, save, openCopyDialog, signOut,
  };
}
