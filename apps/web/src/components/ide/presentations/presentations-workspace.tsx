"use client";

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  PRESENTATION_TEMPLATES,
  PRESENTATION_THEMES,
  PRESENTATION_STATUS_TRANSITIONS,
  PRESENTATION_TRANSITION_TARGETS,
  applyLayout,
  type DocumentSummaryDto,
  type PresentationDto,
  type PresentationOutline,
  type PresentationSourceKind,
  type PresentationRevisionDto,
  type PresentationStatus,
  type AiSlideEditPrevious,
  type PresentationLayoutId,
  type PresentationTemplateId,
  type PresentationThemeId,
  type PresentationTransitionAction,
  type SlideElement,
  type SlideSummaryDto,
  type VisualResolution,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { listDocuments } from "@/lib/api/documents";
import {
  addSlide,
  aiEditSlide,
  addSlideElement,
  convertDocumentToPresentation,
  createPresentation,
  generatePresentationFromSource,
  createPresentationFromTemplate,
  deleteSlide,
  deleteSlideElement,
  getPresentation,
  getPresentationHistory,
  getSlide,
  getSlideVisuals,
  listPresentations,
  listSlides,
  reorderSlides,
  transitionPresentation,
  updatePresentation,
  updateSlide,
  updateSlideElement,
  type PresentationSlide,
} from "@/lib/api/presentations";
import { NarrativeOutlinePanel } from "./narrative-outline-panel";
import { EvidencePanel } from "./evidence-panel";
import { SpeakerNotesPanel } from "./speaker-notes-panel";
import { QualityPanel } from "./quality-panel";
import { LivingPanel } from "./living-panel";
import { HistoryPanel } from "./history-panel";
import { CommentsPanel } from "./comments-panel";
import { ExportPanel } from "./export-panel";
import { SharePanel } from "./share-panel";
import { PresentationMode } from "./presentation-mode";
import { SlideRenderer } from "./slide-renderer";
import { ElementInspector, SlideEditorStage, newSlideElementId } from "./slide-editor";

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  width: "100%",
  background: "transparent",
  color: "inherit",
};

const ACTION_LABELS: Record<PresentationTransitionAction, string> = {
  submit: "Submit for review",
  approve: "Approve",
  publish: "Publish",
  archive: "Archive",
  reopen: "Reopen as draft",
};

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Stage 3.13.3/3.13.4: presentation studio. Left slide navigator,
 * center slide editor (drag/select/text-edit), right inspector
 * (deck facts, element editor, speaker notes), bottom presenter
 * panel. Layouts/themes/templates arrive in 3.13.5–3.13.7.
 */
export function PresentationsWorkspace(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;

  const [decks, setDecks] = useState<PresentationDto[]>([]);
  const [deckId, setDeckId] = useState<string>("");
  const [deck, setDeck] = useState<PresentationDto | null>(null);
  const [summaries, setSummaries] = useState<SlideSummaryDto[]>([]);
  const [fullSlides, setFullSlides] = useState<Record<string, PresentationSlide>>({});
  const [selectedSlideId, setSelectedSlideId] = useState<string>("");
  const [presenting, setPresenting] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [draftElements, setDraftElements] = useState<SlideElement[]>([]);
  // Mirrors draftElements for drag-end reads: the renderer's window
  // pointer-up listener closes over the props from pointer-down time,
  // so state alone would be stale when onMoveEnd fires.
  const draftElementsRef = useRef<SlideElement[]>([]);
  const [titleInput, setTitleInput] = useState("");
  const [templateIdInput, setTemplateIdInput] = useState<string>("");
  const [documents, setDocuments] = useState<DocumentSummaryDto[]>([]);
  const [convertDocumentId, setConvertDocumentId] = useState<string>("");
  const [sourceKind, setSourceKind] = useState<PresentationSourceKind>("ROADMAP");
  const [sourceAnchorId, setSourceAnchorId] = useState<string>("");
  const [externalOutline, setExternalOutline] = useState<{
    deckId: string;
    outline: PresentationOutline;
  } | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [aiInstruction, setAiInstruction] = useState("");
  const [lastAiUndo, setLastAiUndo] = useState<{
    slideId: string;
    previous: AiSlideEditPrevious;
  } | null>(null);
  const [history, setHistory] = useState<PresentationRevisionDto[] | null>(null);
  // 3.13.11: live visual bindings for the selected slide's stage.
  const [visuals, setVisuals] = useState<Record<string, VisualResolution>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDeckList = useCallback(async () => {
    if (!projectId) return;
    const rows = await listPresentations(projectId, { limit: 100 });
    setDecks(rows);
    setDeckId((current) => current || rows[0]?.id || "");
  }, [projectId]);

  const loadDeck = useCallback(async (id: string) => {
    const [fresh, sums] = await Promise.all([getPresentation(id), listSlides(id)]);
    setDeck(fresh);
    setSummaries(sums);
    const fulls = await Promise.all(
      sums.map(async (s) => {
        try {
          return await getSlide(s.id);
        } catch {
          return null;
        }
      }),
    );
    const byId: Record<string, PresentationSlide> = {};
    for (const full of fulls) if (full) byId[full.id] = full;
    setFullSlides(byId);
    setSelectedSlideId((current) =>
      current && sums.some((s) => s.id === current) ? current : (sums[0]?.id ?? ""),
    );
  }, []);

  useEffect(() => {
    loadDeckList().catch((err: unknown) => setError(errText(err)));
  }, [loadDeckList]);

  useEffect(() => {
    if (!deckId) {
      setDeck(null);
      setSummaries([]);
      setFullSlides({});
      setSelectedSlideId("");
      return;
    }
    loadDeck(deckId).catch((err: unknown) => setError(errText(err)));
  }, [deckId, loadDeck]);

  const selectedSlide = selectedSlideId ? (fullSlides[selectedSlideId] ?? null) : null;

  const selectedSlideVersion = selectedSlide?.version ?? 0;
  useEffect(() => {
    if (!deckId || !selectedSlideId) {
      setVisuals({});
      return;
    }
    let cancelled = false;
    setVisuals({});
    getSlideVisuals(deckId, selectedSlideId)
      .then((res) => {
        if (cancelled) return;
        const byId: Record<string, VisualResolution> = {};
        for (const visual of res.visuals) byId[visual.elementId] = visual;
        setVisuals(byId);
      })
      .catch(() => {
        if (!cancelled) setVisuals({});
      });
    return () => {
      cancelled = true;
    };
  }, [deckId, selectedSlideId, selectedSlideVersion]);

  useEffect(() => {
    setNotesDraft(selectedSlide?.speakerNotes ?? "");
  }, [selectedSlideId, selectedSlide?.speakerNotes]);

  // Draft elements mirror the selected slide; drag edits stay local
  // until pointer-up persists them.
  useEffect(() => {
    const full = selectedSlideId ? fullSlides[selectedSlideId] : undefined;
    if (!full) {
      setDraftElements([]);
      draftElementsRef.current = [];
      setSelectedElementId(null);
      return;
    }
    const copies = full.elements.map((el) => ({ ...el }));
    setDraftElements(copies);
    draftElementsRef.current = copies;
    setSelectedElementId((current) =>
      current && full.elements.some((el) => el.id === current)
        ? current
        : (full.elements[0]?.id ?? null),
    );
  }, [selectedSlideId, fullSlides]);

  const guard = async (op: string, fn: () => Promise<void>) => {
    setBusy(op);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const msg = errText(err);
      if (msg.includes("modified by someone else") && deckId) {
        setNotice("This changed elsewhere — reloaded the latest version.");
        void loadDeck(deckId).catch(() => undefined);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(null);
    }
  };

  const reloadAll = async (id: string) => {
    await loadDeck(id);
    await loadDeckList();
  };

  const onCreateDeck = () =>
    guard("create", async () => {
      const title = titleInput.trim();
      if (!title || !projectId) return;
      const created = await createPresentation(projectId, { title });
      setTitleInput("");
      setDecks((rows) => [created, ...rows]);
      setDeckId(created.id);
      setNotice(`Created “${created.title}”`);
    });

  const onCreateFromTemplate = () =>
    guard("create-template", async () => {
      const title = titleInput.trim();
      if (!title || !projectId || !templateIdInput) return;
      const created = await createPresentationFromTemplate(projectId, {
        title,
        templateId: templateIdInput as PresentationTemplateId,
      });
      setTitleInput("");
      setTemplateIdInput("");
      setDecks((rows) => [created, ...rows]);
      setDeckId(created.id);
      setNotice(`Created “${created.title}” from template`);
    });

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    listDocuments(projectId)
      .then((rows) => {
        if (!cancelled) setDocuments(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const onConvertDocument = () =>
    guard("convert-document", async () => {
      if (!projectId || !convertDocumentId) return;
      const result = await convertDocumentToPresentation(projectId, {
        documentId: convertDocumentId,
      });
      setDecks((rows) => [result.deck, ...rows]);
      setDeckId(result.deck.id);
      setExternalOutline({ deckId: result.deck.id, outline: result.outline });
      setNotice(`Converted document into “${result.deck.title}” — review the outline`);
    });

  const onGenerateFromSource = () =>
    guard("generate-from-source", async () => {
      if (!projectId) return;
      const anchor = sourceAnchorId.trim();
      const result = await generatePresentationFromSource(projectId, {
        sourceKind,
        ...(anchor ? { sourceId: anchor } : {}),
      });
      setDecks((rows) => [result.deck, ...rows]);
      setDeckId(result.deck.id);
      setExternalOutline({ deckId: result.deck.id, outline: result.outline });
      setNotice(`Generated “${result.deck.title}” from ${sourceKind} — review the outline`);
    });

  const onTransition = (action: PresentationTransitionAction) => {
    if (!deck) return;
    guard("transition", async () => {
      await transitionPresentation(deck.id, { action, expectedVersion: deck.version });
      await reloadAll(deck.id);
      setNotice(`Status: ${ACTION_LABELS[action]}`);
    });
  };

  const onAddSlide = () => {
    if (!deck) return;
    guard("add-slide", async () => {
      const slide = await addSlide(deck.id, { expectedVersion: deck.version });
      setSelectedSlideId(slide.id);
      await reloadAll(deck.id);
      setNotice("Slide added");
    });
  };

  const onDuplicateSlide = (summary: SlideSummaryDto) => {
    if (!deck) return;
    guard("duplicate-slide", async () => {
      const source = fullSlides[summary.id] ?? (await getSlide(summary.id));
      const copy = await addSlide(deck.id, {
        layoutId: source.layoutId,
        speakerNotes: source.speakerNotes,
        elements: source.elements,
        expectedVersion: deck.version,
      });
      const fresh = await getPresentation(deck.id);
      const ids = [...fresh.slideIds];
      const at = ids.indexOf(summary.id);
      const without = ids.filter((id) => id !== copy.id);
      without.splice(at + 1, 0, copy.id);
      await reorderSlides(deck.id, { slideIds: without, expectedVersion: fresh.version });
      setSelectedSlideId(copy.id);
      await reloadAll(deck.id);
      setNotice("Slide duplicated");
    });
  };

  const onDeleteSlide = (summary: SlideSummaryDto) => {
    if (!deck) return;
    guard("delete-slide", async () => {
      await deleteSlide(summary.id, { expectedVersion: deck.version });
      if (selectedSlideId === summary.id) setSelectedSlideId("");
      await reloadAll(deck.id);
      setNotice("Slide deleted");
    });
  };

  const onMoveSlide = (summary: SlideSummaryDto, dir: -1 | 1) => {
    if (!deck) return;
    guard("move-slide", async () => {
      const ids = [...deck.slideIds];
      const at = ids.indexOf(summary.id);
      const to = at + dir;
      if (at < 0 || to < 0 || to >= ids.length) return;
      [ids[at], ids[to]] = [ids[to] as string, ids[at] as string];
      await reorderSlides(deck.id, { slideIds: ids, expectedVersion: deck.version });
      await reloadAll(deck.id);
    });
  };

  const onSaveNotes = () => {
    if (!selectedSlide) return;
    guard("save-notes", async () => {
      await updateSlide(selectedSlide.id, {
        speakerNotes: notesDraft.trim() ? notesDraft : null,
        expectedVersion: selectedSlide.version,
      });
      await loadDeck(deck?.id ?? "");
      setNotice("Speaker notes saved");
    });
  };

  const onToggleHistory = () => {
    if (!deck) return;
    if (history) {
      setHistory(null);
      return;
    }
    guard("history", async () => {
      setHistory(await getPresentationHistory(deck.id));
    });
  };

  // ── Element editing (3.13.4) ──────────────────────────────────────

  const persistElement = (element: SlideElement) => {
    if (!selectedSlide || !deck) return;
    guard("save-element", async () => {
      await updateSlideElement(selectedSlide.id, element.id, {
        element,
        expectedVersion: selectedSlide.version,
      });
      await loadDeck(deck.id);
      setNotice("Element saved");
    });
  };

  const onMoveElement = (elementId: string, x: number, y: number) => {
    const next = draftElementsRef.current.map((el) => (el.id === elementId ? { ...el, x, y } : el));
    draftElementsRef.current = next;
    setDraftElements(next);
  };

  const onMoveEnd = (elementId: string) => {
    const draft = draftElementsRef.current.find((el) => el.id === elementId);
    const saved = selectedSlide?.elements.find((el) => el.id === elementId);
    if (!draft || !saved) return;
    if (draft.x === saved.x && draft.y === saved.y) return;
    persistElement(draft);
  };

  const onAddElement = (kind: "TEXT" | "SHAPE") => {
    if (!selectedSlide || !deck) return;
    const element: SlideElement =
      kind === "TEXT"
        ? {
            id: newSlideElementId(),
            kind,
            x: 80,
            y: 80,
            width: 600,
            height: 90,
            text: "New text",
          }
        : {
            id: newSlideElementId(),
            kind,
            x: 80,
            y: 80,
            width: 300,
            height: 160,
            shape: "RECT",
            fill: "#2563eb",
          };
    guard("add-element", async () => {
      await addSlideElement(selectedSlide.id, {
        element,
        expectedVersion: selectedSlide.version,
      });
      setSelectedElementId(element.id);
      await loadDeck(deck.id);
      setNotice("Element added");
    });
  };

  const onDuplicateElement = (source: SlideElement) => {
    if (!selectedSlide || !deck) return;
    const copy: SlideElement = {
      ...source,
      id: newSlideElementId(),
      x: source.x + 24,
      y: source.y + 24,
    };
    guard("duplicate-element", async () => {
      await addSlideElement(selectedSlide.id, {
        element: copy,
        expectedVersion: selectedSlide.version,
      });
      setSelectedElementId(copy.id);
      await loadDeck(deck.id);
      setNotice("Element duplicated");
    });
  };

  // 3.13.5: apply a shared layout — pure transform over current
  // draft elements, persisted as one version-checked slide update.
  // Freeform (null) only clears layoutId, keeping positions.
  const onApplyLayout = (layoutId: PresentationLayoutId | null) => {
    if (!selectedSlide || !deck) return;
    guard("apply-layout", async () => {
      if (layoutId === null) {
        await updateSlide(selectedSlide.id, {
          layoutId: null,
          expectedVersion: selectedSlide.version,
        });
        setNotice("Layout cleared (freeform)");
      } else {
        const next = applyLayout({ elements: draftElementsRef.current }, layoutId);
        await updateSlide(selectedSlide.id, {
          layoutId,
          elements: next.elements,
          expectedVersion: selectedSlide.version,
        });
        setNotice(`Layout applied: ${layoutId}`);
      }
      await loadDeck(deck.id);
    });
  };

  // 3.13.6: switch the deck theme (built-in base; brand overrides
  // persist on the deck and merge at render time).
  const onThemeChange = (themeId: PresentationThemeId) => {
    if (!deck) return;
    guard("apply-theme", async () => {
      await updatePresentation(deck.id, { themeId, expectedVersion: deck.version });
      await loadDeck(deck.id);
      setNotice(`Theme applied: ${themeId}`);
    });
  };

  // 3.13.10: AI edit the selected slide; the result's pre-edit
  // state powers Undo (restore through version-checked APIs).
  const onAiEdit = () => {
    if (!selectedSlide || !deck || !aiInstruction.trim()) return;
    guard("ai-edit", async () => {
      const result = await aiEditSlide(deck.id, selectedSlide.id, {
        instruction: aiInstruction.trim(),
        scopeElementIds: selectedElementId ? [selectedElementId] : undefined,
      });
      setLastAiUndo({ slideId: selectedSlide.id, previous: result.previous });
      await loadDeck(deck.id);
      setNotice(result.summary || "AI edit applied");
    });
  };

  const onUndoAiEdit = () => {
    if (!lastAiUndo || !deck) return;
    const undo = lastAiUndo;
    guard("ai-undo", async () => {
      const freshSlide = await getSlide(undo.slideId);
      await updateSlide(undo.slideId, {
        layoutId: undo.previous.layoutId,
        elements: undo.previous.elements,
        expectedVersion: freshSlide.version,
      });
      const freshDeck = await getPresentation(deck.id);
      if ((freshDeck.themeId ?? null) !== undo.previous.deckThemeId) {
        await updatePresentation(deck.id, {
          themeId: undo.previous.deckThemeId,
          expectedVersion: freshDeck.version,
        });
      }
      setLastAiUndo(null);
      await loadDeck(deck.id);
      setNotice("AI edit undone");
    });
  };

  const onDeleteElement = (elementId: string) => {
    if (!selectedSlide || !deck) return;
    guard("delete-element", async () => {
      await deleteSlideElement(selectedSlide.id, elementId, {
        expectedVersion: selectedSlide.version,
      });
      setSelectedElementId(null);
      await loadDeck(deck.id);
      setNotice("Element deleted");
    });
  };

  const availableActions = (
    Object.entries(PRESENTATION_TRANSITION_TARGETS) as Array<
      [PresentationTransitionAction, PresentationStatus]
    >
  ).filter(([, target]) => deck && PRESENTATION_STATUS_TRANSITIONS[deck.status].includes(target));

  return (
    <section
      aria-label="Presentation studio"
      className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[210px_minmax(320px,1fr)_280px] overflow-x-auto">
        <div
          aria-label="Slide navigator"
          className="flex min-h-0 flex-col gap-2 overflow-y-auto border-r p-3"
        >
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Deck
            <select
              aria-label="Presentation deck"
              style={inputStyle}
              value={deckId}
              onChange={(e) => setDeckId(e.target.value)}
            >
              {decks.length === 0 ? <option value="">No presentations</option> : null}
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            New deck title
            <input
              aria-label="New presentation title"
              style={inputStyle}
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Quarterly review"
            />
          </label>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !titleInput.trim()}
            onClick={() => void onCreateDeck()}
          >
            Create presentation
          </button>
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Template
            <select
              aria-label="Presentation template"
              style={inputStyle}
              value={templateIdInput}
              onChange={(e) => setTemplateIdInput(e.target.value)}
            >
              <option value="">Blank deck</option>
              {PRESENTATION_TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !titleInput.trim() || !templateIdInput}
            onClick={() => void onCreateFromTemplate()}
          >
            Create from template
          </button>
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Document
            <select
              aria-label="Conversion document"
              style={inputStyle}
              value={convertDocumentId}
              onChange={(e) => setConvertDocumentId(e.target.value)}
            >
              <option value="">Select a document</option>
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} ({doc.documentType})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !convertDocumentId}
            onClick={() => void onConvertDocument()}
          >
            Convert document
          </button>
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Source studio
            <select
              aria-label="Source studio"
              style={inputStyle}
              value={sourceKind}
              onChange={(e) => setSourceKind(e.target.value as PresentationSourceKind)}
            >
              {(
                [
                  "RESEARCH",
                  "IDEATION",
                  "REQUIREMENTS",
                  "ROADMAP",
                  "TASKS",
                  "DECISIONS",
                  "GRAPH",
                ] as const
              ).map((kind) => (
                <option key={kind} value={kind}>
                  {kind}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Anchor entity id (optional)
            <input
              aria-label="Source entity id"
              style={inputStyle}
              value={sourceAnchorId}
              onChange={(e) => setSourceAnchorId(e.target.value)}
              placeholder="Leave blank for studio-wide generation"
            />
          </label>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null}
            onClick={() => void onGenerateFromSource()}
          >
            Generate from source
          </button>

          <div className="mt-2 flex flex-col gap-2">
            {summaries.map((summary) => {
              const full = fullSlides[summary.id];
              const active = summary.id === selectedSlideId;
              return (
                <div
                  key={summary.id}
                  className="rounded border p-1"
                  style={{
                    borderColor: active ? "#2563eb" : "var(--border)",
                    borderWidth: active ? 2 : 1,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Slide ${summary.order + 1}`}
                    className="block w-full cursor-pointer"
                    onClick={() => setSelectedSlideId(summary.id)}
                  >
                    <SlideRenderer
                      elements={full?.elements ?? []}
                      themeId={deck?.themeId}
                      themeOverrides={deck?.themeOverrides}
                    />
                    <span className="text-[11px]">
                      {summary.order + 1}. {summary.elementCount} elements
                    </span>
                  </button>
                  <div className="flex gap-1 pt-1">
                    <button
                      type="button"
                      aria-label="Move slide up"
                      style={btnStyle}
                      disabled={busy !== null || summary.order === 0}
                      onClick={() => void onMoveSlide(summary, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="Move slide down"
                      style={btnStyle}
                      disabled={busy !== null || summary.order === summaries.length - 1}
                      onClick={() => void onMoveSlide(summary, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label="Duplicate slide"
                      style={btnStyle}
                      disabled={busy !== null}
                      onClick={() => void onDuplicateSlide(summary)}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      aria-label="Delete slide"
                      style={btnStyle}
                      disabled={busy !== null}
                      onClick={() => void onDeleteSlide(summary)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
            {deck ? (
              <button
                type="button"
                style={btnStyle}
                disabled={busy !== null}
                onClick={() => void onAddSlide()}
              >
                Add slide
              </button>
            ) : null}
          </div>
        </div>

        <div aria-label="Slide editor" className="flex min-h-0 flex-col gap-2 overflow-y-auto p-4">
          {deck ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">{deck.title}</h2>
                <span
                  className="rounded px-2 py-0.5 text-[11px]"
                  style={{ background: "var(--panel)" }}
                >
                  {deck.status} · v{deck.version}
                </span>
                {availableActions.map(([action]) => (
                  <button
                    key={action}
                    type="button"
                    style={btnStyle}
                    disabled={busy !== null}
                    onClick={() => void onTransition(action)}
                  >
                    {ACTION_LABELS[action]}
                  </button>
                ))}
              </div>
              {selectedSlide ? (
                <SlideEditorStage
                  slide={selectedSlide}
                  draftElements={draftElements}
                  selectedElementId={selectedElementId}
                  busy={busy !== null}
                  onSelectElement={setSelectedElementId}
                  onMoveElement={onMoveElement}
                  onMoveEnd={onMoveEnd}
                  onAddElement={onAddElement}
                  onApplyLayout={onApplyLayout}
                  themeId={deck.themeId}
                  themeOverrides={deck.themeOverrides}
                  visuals={visuals}
                />
              ) : (
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  No slide selected. Add a slide to begin.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Create a presentation to open the studio.
            </p>
          )}
        </div>

        <div
          aria-label="Presentation inspector"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto border-l p-3"
        >
          <div>
            <h3 className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
              DECK
            </h3>
            {deck ? (
              <dl className="mt-1 flex flex-col gap-1 text-xs">
                <div>Status: {deck.status}</div>
                <div>Version: {deck.version}</div>
                <div>Slides: {deck.slideIds.length}</div>
                <div>
                  <label className="flex flex-col gap-1 font-semibold">
                    Theme
                    <select
                      aria-label="Presentation theme"
                      style={inputStyle}
                      disabled={busy !== null}
                      value={deck.themeId ?? "DEFAULT"}
                      onChange={(e) => onThemeChange(e.target.value as PresentationThemeId)}
                    >
                      {PRESENTATION_THEMES.map((theme) => (
                        <option key={theme.id} value={theme.id}>
                          {theme.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div>Description: {deck.description ?? "—"}</div>
              </dl>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                No deck selected.
              </p>
            )}
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
              SLIDE ELEMENTS
            </h3>
            {selectedSlide ? (
              <ElementInspector
                slideId={selectedSlide.id}
                elements={draftElements}
                selectedElementId={selectedElementId}
                busy={busy !== null}
                onSelectElement={setSelectedElementId}
                onSaveElement={persistElement}
                onDeleteElement={onDeleteElement}
                onDuplicateElement={onDuplicateElement}
              />
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                No slide selected.
              </p>
            )}
          </div>
          {deck && selectedSlide ? (
            <div className="border-t pt-2">
              <EvidencePanel
                deckId={deckId}
                slideId={selectedSlide.id}
                slideVersion={selectedSlide.version}
                disabled={busy !== null}
                onChanged={() => void loadDeck(deckId).catch(() => undefined)}
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-2 border-t pt-2">
            <h3 className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
              AI EDIT
            </h3>
            <label
              className="flex flex-col gap-1 text-xs font-semibold"
              style={{ color: "var(--muted)" }}
            >
              Instruction
              <input
                aria-label="AI edit instruction"
                style={inputStyle}
                value={aiInstruction}
                disabled={!selectedSlide}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder="Change the title to Launch and add a metric"
              />
            </label>
            <button
              type="button"
              style={btnStyle}
              disabled={busy !== null || !selectedSlide || !aiInstruction.trim()}
              onClick={() => void onAiEdit()}
            >
              Apply AI edit
            </button>
            {lastAiUndo ? (
              <button
                type="button"
                style={btnStyle}
                disabled={busy !== null || !deck}
                onClick={() => void onUndoAiEdit()}
              >
                Undo AI edit
              </button>
            ) : null}
          </div>
          <label
            className="flex flex-col gap-1 text-xs font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Speaker notes
            <textarea
              aria-label="Speaker notes"
              style={{ ...inputStyle, minHeight: 90 }}
              value={notesDraft}
              disabled={!selectedSlide}
              onChange={(e) => setNotesDraft(e.target.value)}
            />
          </label>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !selectedSlide}
            onClick={() => void onSaveNotes()}
          >
            Save notes
          </button>
          {deck ? (
            <NarrativeOutlinePanel
              deckId={deck.id}
              onChanged={() => reloadAll(deck.id)}
              onNotice={setNotice}
              externalOutline={externalOutline?.deckId === deck.id ? externalOutline.outline : null}
              externalDeckId={externalOutline?.deckId}
            />
          ) : null}
          {deck ? (
            <SpeakerNotesPanel
              deckId={deck.id}
              onChanged={() => reloadAll(deck.id)}
              onNotice={setNotice}
            />
          ) : null}
          {deck ? <QualityPanel deckId={deck.id} onSelectSlide={setSelectedSlideId} /> : null}
          {deck ? <LivingPanel deckId={deck.id} onChanged={() => reloadAll(deck.id)} /> : null}
          {deck ? (
            <HistoryPanel
              deckId={deck.id}
              deckVersion={deck.version}
              onChanged={() => reloadAll(deck.id)}
              onNotice={setNotice}
            />
          ) : null}
          {deck ? (
            <CommentsPanel
              deckId={deck.id}
              deckVersion={deck.version}
              deckStatus={deck.status}
              selectedSlideId={selectedSlideId}
              onSelectSlide={setSelectedSlideId}
              onChanged={() => reloadAll(deck.id)}
              onNotice={setNotice}
            />
          ) : null}
          {deck ? <ExportPanel deckId={deck.id} /> : null}
          {deck ? <SharePanel deckId={deck.id} /> : null}
        </div>
      </div>

      <div aria-label="Presenter panel" className="border-t p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
            PRESENTER
          </span>
          <span className="text-xs">
            {selectedSlide?.speakerNotes?.trim()
              ? selectedSlide.speakerNotes
              : "No speaker notes for this slide yet."}
          </span>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !deck}
            onClick={() => void onToggleHistory()}
          >
            {history ? "Hide history" : "Show history"}
          </button>
          <button
            type="button"
            style={btnStyle}
            disabled={busy !== null || !deck}
            aria-label="Start presentation"
            onClick={() => setPresenting(true)}
          >
            Present
          </button>
          {busy ? <span className="text-xs">{busy}…</span> : null}
          {notice ? <span className="text-xs">{notice}</span> : null}
        </div>
        {error ? (
          <p role="alert" className="mt-1 text-xs" style={{ color: "#dc2626" }}>
            {error}
          </p>
        ) : null}
        {history ? (
          <ul className="mt-1 flex flex-col gap-0.5 text-xs">
            {history.map((rev) => (
              <li key={rev.id}>
                v{rev.version} — {rev.summary ?? "updated"} · {rev.createdAt}
              </li>
            ))}
            {history.length === 0 ? <li>No revisions yet.</li> : null}
          </ul>
        ) : null}
      </div>
      {presenting && deck ? (
        <PresentationMode
          deckId={deck.id}
          slideIds={deck.slideIds}
          slidesById={fullSlides}
          themeId={deck.themeId}
          themeOverrides={deck.themeOverrides}
          onClose={() => setPresenting(false)}
        />
      ) : null}
    </section>
  );
}
