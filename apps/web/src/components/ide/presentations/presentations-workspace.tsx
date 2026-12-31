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
  computeAlignmentSnap,
  moveElementWithGroup,
  slideGroupMemberIds,
  type AlignmentSnapGuide,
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
import { LayerPanel } from "./layer-panel";
import { OpsFeedPanel } from "./ops-feed-panel";
import { CommandPalette } from "./command-palette";
import { SourcePreview } from "./source-preview";
import { SlideRenderer } from "./slide-renderer";
import { ElementInspector, SlideEditorStage, newSlideElementId } from "./slide-editor";

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: "6px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "var(--surface-container-lowest)",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 12,
  width: "100%",
  background: "var(--surface-container-lowest)",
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
  // 3.13.22: advanced-UX state — drag guides, element-op undo
  // stack, focus mode, slide search, DnD reorder, palette.
  const [alignGuides, setAlignGuides] = useState<AlignmentSnapGuide[]>([]);
  const elementHistoryRef = useRef<SlideElement[][]>([]);
  const [focusMode, setFocusMode] = useState(false);
  const [slideSearch, setSlideSearch] = useState("");
  const [draggedSlideId, setDraggedSlideId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [draftElements, setDraftElements] = useState<SlideElement[]>([]);
  // Mirrors draftElements for drag-end reads: the renderer's window
  // pointer-up listener closes over the props from pointer-down time,
  // so state alone would be stale when onMoveEnd fires.
  const draftElementsRef = useRef<SlideElement[]>([]);
  // 3.13.23: autosave mirrors (latest draft + slides for timers).
  const notesDraftRef = useRef("");
  const notesFocusedRef = useRef(false);
  const fullSlidesRef = useRef<Record<string, PresentationSlide>>({});
  const [autosaving, setAutosaving] = useState(false);
  const [lastAutosaveAt, setLastAutosaveAt] = useState<string | null>(null);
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

  // 3.13.23: keep refs current for the autosave timer.
  useEffect(() => {
    notesDraftRef.current = notesDraft;
  }, [notesDraft]);
  useEffect(() => {
    fullSlidesRef.current = fullSlides;
  }, [fullSlides]);

  // Sync the draft from the saved slide — but never while the
  // user is typing in the notes box (autosave writes would
  // otherwise revert freshly typed characters).
  useEffect(() => {
    if (notesFocusedRef.current) return;
    const saved = selectedSlide?.speakerNotes ?? "";
    setNotesDraft(saved);
    notesDraftRef.current = saved;
  }, [selectedSlideId, selectedSlide?.speakerNotes]);

  // 3.13.23: debounced notes autosave (1s after last keystroke).
  // Reads the latest draft/slide via refs so a save landing
  // mid-typing can never persist a stale version or snapshot.
  const autosaveNotes = async (): Promise<void> => {
    const slideId = selectedSlideId;
    if (!slideId || !deck) return;
    const slide = fullSlidesRef.current[slideId];
    if (!slide) return;
    const value = notesDraftRef.current.trim() ? notesDraftRef.current : "";
    if (value === (slide.speakerNotes ?? "")) return;
    setAutosaving(true);
    try {
      await updateSlide(slideId, {
        speakerNotes: value ? value : null,
        expectedVersion: slide.version,
      });
      setLastAutosaveAt(new Date().toLocaleTimeString());
      await loadDeck(deck.id);
    } catch (err) {
      const msg = errText(err);
      if (msg.includes("modified by someone else")) {
        setNotice("Notes changed elsewhere — reloaded the latest version.");
        await loadDeck(deck.id).catch(() => undefined);
      } else {
        setError(msg);
      }
    } finally {
      setAutosaving(false);
    }
  };

  useEffect(() => {
    if (!selectedSlide || !deck) return;
    if (notesDraft === (selectedSlide.speakerNotes ?? "")) return;
    const timer = setTimeout(() => {
      void autosaveNotes();
    }, 1000);
    return () => clearTimeout(timer);
    // autosaveNotes reads refs/current state at fire time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesDraft, selectedSlide?.id, selectedSlide?.speakerNotes, deck?.id]);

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

  // Ref mirror of draggedSlideId: drop must read the drag source
  // synchronously, before React commits the dragstart setState.
  const draggedSlideRef = useRef<string | null>(null);

  // 3.13.22: HTML5 drag-and-drop slide reorder (same endpoint
  // as the move buttons).
  const onDropSlide = (targetId: string) => {
    const draggedId = draggedSlideRef.current;
    if (!deck || !draggedId || draggedId === targetId) return;
    draggedSlideRef.current = null;
    setDraggedSlideId(null);
    guard("drop-slide", async () => {
      const ids = deck.slideIds.filter((id) => id !== draggedId);
      const at = ids.indexOf(targetId);
      if (at < 0) return;
      ids.splice(at, 0, draggedId);
      await reorderSlides(deck.id, { slideIds: ids, expectedVersion: deck.version });
      await reloadAll(deck.id);
      setNotice("Slide moved");
    });
  };

  // 3.13.22: slide search matches serialized element content.
  const matchesSlideSearch = (summary: SlideSummaryDto): boolean => {
    const q = slideSearch.trim().toLowerCase();
    if (!q) return true;
    const full = fullSlides[summary.id];
    return full ? JSON.stringify(full.elements).toLowerCase().includes(q) : false;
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

  // 3.13.22: snapshot current saved elements for Ctrl+Z undo.
  const pushElementHistory = () => {
    if (!selectedSlide) return;
    const stack = elementHistoryRef.current;
    stack.push(selectedSlide.elements.map((el) => ({ ...el })));
    if (stack.length > 50) stack.shift();
  };

  // 3.13.22: persist a whole elements array (group moves, layer
  // reorder, undo) in one version-checked slide update.
  const persistElements = (next: SlideElement[], notice?: string) => {
    if (!selectedSlide || !deck) return;
    guard("save-elements", async () => {
      await updateSlide(selectedSlide.id, {
        elements: next,
        expectedVersion: selectedSlide.version,
      });
      await loadDeck(deck.id);
      if (notice) setNotice(notice);
    });
  };

  const persistElement = (element: SlideElement) => {
    if (!selectedSlide || !deck) return;
    pushElementHistory();
    guard("save-element", async () => {
      await updateSlideElement(selectedSlide.id, element.id, {
        element,
        expectedVersion: selectedSlide.version,
      });
      await loadDeck(deck.id);
      setNotice("Element saved");
    });
  };

  // 3.13.22: drags snap to the 8px grid and to sibling alignment
  // lines (guides shown live); group members move together.
  const onMoveElement = (elementId: string, x: number, y: number) => {
    const current = draftElementsRef.current;
    const dragged = current.find((el) => el.id === elementId);
    if (!dragged) return;
    const memberIds = new Set(slideGroupMemberIds(current, elementId));
    const others = current
      .filter((el) => !memberIds.has(el.id))
      .map((el) => ({ x: el.x, y: el.y, width: el.width, height: el.height }));
    const snapped = computeAlignmentSnap(
      { x, y, width: dragged.width, height: dragged.height },
      others,
    );
    setAlignGuides(snapped.guides);
    const next = moveElementWithGroup(current, elementId, snapped.x, snapped.y);
    draftElementsRef.current = next;
    setDraftElements(next);
  };

  const onMoveEnd = (_elementId: string) => {
    setAlignGuides([]);
    if (!selectedSlide) return;
    const draft = draftElementsRef.current;
    const saved = selectedSlide.elements;
    const changed =
      draft.length !== saved.length ||
      draft.some((el) => {
        const before = saved.find((s) => s.id === el.id);
        return !before || before.x !== el.x || before.y !== el.y;
      });
    if (!changed) return;
    pushElementHistory();
    persistElements(draft);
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
            fill: "var(--primary)",
          };
    pushElementHistory();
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
    pushElementHistory();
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

  // 3.13.22: deleting a grouped element removes its whole group.
  const onDeleteElement = (elementId: string) => {
    if (!selectedSlide || !deck) return;
    const memberIds = new Set(slideGroupMemberIds(draftElementsRef.current, elementId));
    pushElementHistory();
    guard("delete-element", async () => {
      if (memberIds.size <= 1) {
        await deleteSlideElement(selectedSlide.id, elementId, {
          expectedVersion: selectedSlide.version,
        });
      } else {
        await updateSlide(selectedSlide.id, {
          elements: draftElementsRef.current.filter((el) => !memberIds.has(el.id)),
          expectedVersion: selectedSlide.version,
        });
      }
      setSelectedElementId(null);
      await loadDeck(deck.id);
      setNotice(memberIds.size > 1 ? "Group deleted" : "Element deleted");
    });
  };

  // 3.13.22: layer panel — z-order reorder + grouping.
  const onReorderElements = (next: SlideElement[]) => {
    if (!selectedSlide) return;
    pushElementHistory();
    persistElements(next, "Layer order updated");
  };

  const onGroupElements = (elementIds: string[]) => {
    if (!selectedSlide) return;
    const groupId = `grp-${Math.random().toString(36).slice(2, 10)}`;
    const idSet = new Set(elementIds);
    pushElementHistory();
    persistElements(
      draftElementsRef.current.map((el) => (idSet.has(el.id) ? { ...el, groupId } : el)),
      "Elements grouped",
    );
  };

  const onUngroupElement = (elementId: string) => {
    if (!selectedSlide) return;
    const memberIds = new Set(slideGroupMemberIds(draftElementsRef.current, elementId));
    pushElementHistory();
    persistElements(
      draftElementsRef.current.map((el) => {
        if (!memberIds.has(el.id)) return el;
        const copy = { ...el };
        delete copy.groupId;
        return copy;
      }),
      "Group removed",
    );
  };

  // 3.13.22: Ctrl+Z pops the element-op history stack.
  const onUndoElementOp = () => {
    if (!selectedSlide || !deck) return;
    const previous = elementHistoryRef.current.pop();
    if (!previous) {
      setNotice("Nothing to undo");
      return;
    }
    persistElements(previous, "Undid last element change");
  };

  // 3.13.22: keyboard shortcuts — arrows nudge (Shift = x10),
  // Ctrl+D duplicate, Delete removes, Ctrl+Z undo, Ctrl/Cmd+K
  // toggles the AI command palette. Ignored while typing in a
  // field, presenting, or with the palette open (its input owns
  // the keyboard then, except Ctrl+K toggling it shut).
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      const typing =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable === true;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (typing || presenting || paletteOpen) return;
      // One persistence at a time: a shortcut fired mid-save would
      // write with a stale slide version and 409.
      if (busy !== null) return;
      if (!selectedSlide || !selectedElementId) return;
      const current = draftElementsRef.current;
      const selected = current.find((el) => el.id === selectedElementId);
      if (!selected) return;
      const step = event.shiftKey ? 10 : 1;
      if (event.key.startsWith("Arrow")) {
        event.preventDefault();
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        const next = moveElementWithGroup(current, selected.id, selected.x + dx, selected.y + dy);
        draftElementsRef.current = next;
        setDraftElements(next);
        pushElementHistory();
        persistElements(next);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
        event.preventDefault();
        onDuplicateElement(selected);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        onUndoElementOp();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        onDeleteElement(selected.id);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // Handlers close over current slide/selection/busy state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSlide, selectedElementId, presenting, paletteOpen, busy]);

  // 3.13.22: command palette runs through the AI edit endpoint
  // on the selected slide (same path as the AI EDIT box).
  const onRunCommand = (instruction: string) => {
    if (!selectedSlide || !deck) return;
    guard("ai-command", async () => {
      const result = await aiEditSlide(deck.id, selectedSlide.id, {
        instruction,
        scopeElementIds: selectedElementId ? [selectedElementId] : undefined,
      });
      setLastAiUndo({ slideId: selectedSlide.id, previous: result.previous });
      setPaletteOpen(false);
      await loadDeck(deck.id);
      setNotice(result.summary || "AI command applied");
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
      <div
        className="grid min-h-0 min-w-0 flex-1 grid-cols-[210px_minmax(320px,1fr)_280px] overflow-x-auto"
        style={focusMode ? { gridTemplateColumns: "minmax(320px, 1fr)" } : undefined}
      >
        <div
          aria-label="Slide navigator"
          className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-sm"
          style={focusMode ? { display: "none" } : undefined}
        >
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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
          <label className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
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

          <input
            aria-label="Search slides"
            style={inputStyle}
            value={slideSearch}
            onChange={(e) => setSlideSearch(e.target.value)}
            placeholder="Search slide text…"
          />
          {slideSearch.trim() ? (
            <p className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
              {summaries.filter(matchesSlideSearch).length} of {summaries.length} slides match
            </p>
          ) : null}
          <div className="mt-2 flex flex-col gap-2">
            {summaries.filter(matchesSlideSearch).map((summary) => {
              const full = fullSlides[summary.id];
              const active = summary.id === selectedSlideId;
              return (
                <div
                  key={summary.id}
                  className="rounded border p-1"
                  draggable={!slideSearch.trim()}
                  onDragStart={(e) => {
                    draggedSlideRef.current = summary.id;
                    setDraggedSlideId(summary.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    draggedSlideRef.current = null;
                    setDraggedSlideId(null);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    onDropSlide(summary.id);
                  }}
                  style={{
                    borderColor: active ? "var(--primary)" : "var(--outline-variant)",
                    borderWidth: active ? 2 : 1,
                    opacity: draggedSlideId === summary.id ? 0.5 : undefined,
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

        <div
          aria-label="Slide editor"
          className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
        >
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
                <button
                  type="button"
                  style={btnStyle}
                  aria-label="Toggle focus mode"
                  aria-pressed={focusMode}
                  onClick={() => setFocusMode((f) => !f)}
                >
                  {focusMode ? "Exit focus" : "Focus mode"}
                </button>
                <button
                  type="button"
                  style={btnStyle}
                  aria-label="Open AI command palette"
                  disabled={busy !== null || !selectedSlide}
                  onClick={() => setPaletteOpen(true)}
                >
                  AI command
                </button>
                {deck.sourceDocumentId ? (
                  <button
                    type="button"
                    style={btnStyle}
                    aria-label="Toggle source preview"
                    aria-pressed={showSourcePreview}
                    onClick={() => setShowSourcePreview((s) => !s)}
                  >
                    Source preview
                  </button>
                ) : null}
              </div>
              {deck.sourceDocumentId && showSourcePreview ? (
                <SourcePreview documentId={deck.sourceDocumentId} projectId={projectId} />
              ) : null}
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
                  alignGuides={alignGuides}
                />
              ) : (
                <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                  No slide selected. Add a slide to begin.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              Create a presentation to open the studio.
            </p>
          )}
        </div>

        <div
          aria-label="Presentation inspector"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-sm"
          style={focusMode ? { display: "none" } : undefined}
        >
          <div>
            <h3
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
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
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No deck selected.
              </p>
            )}
          </div>
          <div>
            <h3
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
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
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No slide selected.
              </p>
            )}
          </div>
          {selectedSlide ? (
            <LayerPanel
              elements={draftElements}
              selectedElementId={selectedElementId}
              busy={busy !== null}
              onSelectElement={setSelectedElementId}
              onReorderElements={onReorderElements}
              onGroupElements={onGroupElements}
              onUngroupElement={onUngroupElement}
            />
          ) : null}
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
            <h3
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              AI EDIT
            </h3>
            <label
              className="flex flex-col gap-1 text-xs font-semibold"
              style={{ color: "var(--on-surface-variant)" }}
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
            style={{ color: "var(--on-surface-variant)" }}
          >
            Speaker notes
            <textarea
              aria-label="Speaker notes"
              style={{ ...inputStyle, minHeight: 90 }}
              value={notesDraft}
              disabled={!selectedSlide}
              onFocus={() => {
                notesFocusedRef.current = true;
              }}
              onBlur={() => {
                notesFocusedRef.current = false;
                void autosaveNotes();
              }}
              onChange={(e) => setNotesDraft(e.target.value)}
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              style={btnStyle}
              disabled={busy !== null || autosaving || !selectedSlide}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void onSaveNotes()}
            >
              Save notes
            </button>
            {autosaving ? (
              <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                Autosaving…
              </span>
            ) : lastAutosaveAt ? (
              <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                Autosaved {lastAutosaveAt}
              </span>
            ) : null}
          </div>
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
          {deck ? <OpsFeedPanel deckId={deck.id} /> : null}
        </div>
      </div>

      <div aria-label="Presenter panel" className="border-t p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="text-xs font-semibold tracking-wide"
            style={{ color: "var(--on-surface-variant)" }}
          >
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
          <p role="alert" className="mt-1 text-xs" style={{ color: "var(--error)" }}>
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
      <CommandPalette
        open={paletteOpen}
        busy={busy !== null}
        slideLabel={selectedSlide ? `slide ${selectedSlide.order + 1}` : null}
        onClose={() => setPaletteOpen(false)}
        onRun={onRunCommand}
      />
    </section>
  );
}
