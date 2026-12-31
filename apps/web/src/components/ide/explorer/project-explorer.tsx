"use client";

import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { useDocuments } from "@/features/ide/hooks/use-ide-documents";
import {
  createDocument,
  duplicateDocument,
  instantiateTemplate,
  listTemplates,
} from "@/lib/api/documents";
import { documentTypeSchema, type DocumentTemplateDto, type DocumentType } from "@onesource/shared";
import { GenerateDocumentDialog } from "@/components/ide/document/generate-document-dialog";
import { CanvasCreateMenu } from "./canvas-create-menu";
import { duplicateCanvas, listCanvases } from "@/lib/api/canvas";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useExplorerFavorites } from "@/features/ide/hooks/use-explorer-favorites";
import type { ExplorerGroup, ExplorerItem } from "@/features/ide/types/ide";
import { cn } from "@/lib/utils";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";
import {
  BarChart3,
  Blocks,
  File,
  FileText,
  FlaskConical,
  Folder,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  ListTodo,
  Milestone,
  MoreHorizontal,
  PenTool,
  Presentation,
  Scale,
  Star,
  Target,
  type LucideIcon,
} from "lucide-react";

const ARTIFACT_GROUPS: Record<string, string[]> = {
  Canvas: ["CANVAS", "DIAGRAM"],
  Documents: ["DOCUMENT"],
  Roadmaps: ["ROADMAP"],
  Presentations: ["PRESENTATION"],
};

const ENTITY_GROUPS: Record<string, string[]> = {
  Research: ["SOURCE"],
  Ideation: ["INSIGHT", "OPPORTUNITY"],
  Strategy: ["GOAL", "PRODUCT"],
  Requirements: ["REQUIREMENT"],
  Roadmaps: ["ROADMAP", "ROADMAP_ITEM"],
  Tasks: ["TASK"],
  Decisions: ["DECISION"],
  Analytics: ["METRIC"],
  Features: ["FEATURE"],
};

// Wave 5 (doc 22): per-group icons (decorative; group text labels stay
// the accessible names) and per-type row icons.
const GROUP_ICONS: Record<string, LucideIcon> = {
  "Product Overview": LayoutDashboard,
  Research: FlaskConical,
  Ideation: Lightbulb,
  Canvas: PenTool,
  Documents: FileText,
  Strategy: Target,
  Requirements: ListChecks,
  Roadmaps: Milestone,
  Tasks: ListTodo,
  Decisions: Scale,
  Presentations: Presentation,
  Analytics: BarChart3,
  Features: Blocks,
};

const ITEM_ICONS: Record<string, LucideIcon> = {
  DOCUMENT: FileText,
  CANVAS: PenTool,
  DIAGRAM: PenTool,
  ROADMAP: Milestone,
  ROADMAP_ITEM: Milestone,
  PRESENTATION: Presentation,
  REQUIREMENT: ListChecks,
  DECISION: Scale,
  TASK: ListTodo,
  METRIC: BarChart3,
  SOURCE: FlaskConical,
  INSIGHT: Lightbulb,
  OPPORTUNITY: Lightbulb,
  GOAL: Target,
  FEATURE: Blocks,
};

const GROUP_ORDER = [
  "Product Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmaps",
  "Tasks",
  "Decisions",
  "Presentations",
  "Analytics",
  "Features",
];

/**
 * 3.1.3: Project Explorer.
 * Shows links to real artifacts and Product Brain entities in the active
 * project. Stores no content. Click opens a center tab. The ⋯ menu renames,
 * duplicates (artifacts), archives, and toggles favorites. Group headers
 * expand and collapse. Arrow keys move focus between rows.
 */
export function ProjectExplorer(): JSX.Element {
  const ide = useIde();
  const {
    artifacts,
    error: artifactError,
    rename: renameArtifact,
    duplicate,
    archive: archiveArtifact,
    restore: restoreArtifact,
  } = useArtifacts(ide.projectId);
  // 3.4.4: documents are artifacts with a 1:1 Document row; the explorer
  // routes create/duplicate for them to the documents API.
  const { documents } = useDocuments(ide.projectId);
  const documentIds = useMemo(() => new Set(documents.map((doc) => doc.artifactId)), [documents]);
  const [newDocType, setNewDocType] = useState<DocumentType>("PRD");
  // 3.4.5: template picker ("" = blank document of the chosen type).
  const [templates, setTemplates] = useState<DocumentTemplateDto[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [templateVars, setTemplateVars] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!ide.projectId) {
      setTemplates([]);
      return;
    }
    let cancelled = false;
    listTemplates(ide.projectId)
      .then((rows) => {
        if (!cancelled) setTemplates(rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setTemplates([]);
      });
    return () => {
      cancelled = true;
    };
  }, [ide.projectId, ide.dataVersion]);
  const selectedTemplate = templates.find((template) => template.id === templateId) ?? null;
  // 3.4.6: AI generation dialog.
  const [generateOpen, setGenerateOpen] = useState(false);
  const {
    entities,
    error: brainError,
    rename: renameEntity,
    archive: archiveEntity,
    restore: restoreEntity,
  } = useBrain(ide.projectId);
  const favorites = useExplorerFavorites(ide.projectId);
  const [query, setQuery] = useState("");
  // 3.1.9: expansion and show-archived come from the saved session.
  const showArchived = ide.session.explorerShowArchived;
  const openGroups = ide.session.explorerOpenGroups;
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [note, setNote] = useState("");
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!menuId) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuId(null);
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-explorer-row], [data-explorer-menu]")) setMenuId(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [menuId]);

  // 3.6.5: sidebar Canvas navigation reveals this section.
  useEffect(() => {
    const onReveal = () => {
      ide.setExplorerGroupOpen("Canvas", true);
      requestAnimationFrame(() => {
        document
          .querySelector('[data-explorer-group="Canvas"]')
          ?.scrollIntoView({ block: "nearest" });
      });
    };
    window.addEventListener("framelyt:reveal-canvas-section", onReveal);
    return () => window.removeEventListener("framelyt:reveal-canvas-section", onReveal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = useMemo(() => {
    const filter = query.trim().toLowerCase();
    const keep = (status: string) => showArchived || status !== "ARCHIVED";
    const items: ExplorerItem[] = [
      ...artifacts
        .filter((item) => keep(item.status))
        .map((item): ExplorerItem => ({
          kind: "artifact",
          id: item.id,
          title: item.title,
          type: item.type,
          status: item.status,
          version: item.currentVersion,
          updatedAt: item.updatedAt,
        })),
      ...entities
        .filter((item) => keep(item.status))
        .map((item): ExplorerItem => ({
          kind: "entity",
          id: item.id,
          title: item.title,
          type: item.type,
          status: item.status,
          version: item.version,
          updatedAt: item.updatedAt,
          payload: item.payload,
        })),
    ];
    return filter ? items.filter((item) => item.title.toLowerCase().includes(filter)) : items;
  }, [artifacts, entities, query, showArchived]);

  const groups = useMemo<ExplorerGroup[]>(() => {
    return GROUP_ORDER.map((label) => {
      if (label === "Product Overview") return { id: label, label, items: [] };
      const entityTypes = ENTITY_GROUPS[label] ?? [];
      const artifactTypes = ARTIFACT_GROUPS[label] ?? [];
      // Roadmaps holds milestone entities plus ROADMAP artifacts.
      const roadmapEntities =
        label === "Roadmaps"
          ? visible.filter((item) => item.kind === "entity" && item.type === "MILESTONE")
          : [];
      const items = [
        ...roadmapEntities,
        ...visible.filter(
          (item) =>
            (item.kind === "entity" && entityTypes.includes(item.type)) ||
            (item.kind === "artifact" && artifactTypes.includes(item.type)),
        ),
      ];
      return { id: label, label, items };
    });
  }, [visible]);

  const recent = useMemo(
    () => [...visible].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8),
    [visible],
  );

  // 3.4.18: documents-only recents (same updatedAt ordering, documents
  // filtered via the documents list). The explorer search above already
  // matches document titles across the project and opens them directly.
  const recentDocuments = useMemo(
    () =>
      [...visible]
        .filter((item) => item.kind === "artifact" && documentIds.has(item.id))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 5),
    [visible, documentIds],
  );

  const favoriteItems = useMemo(
    () => visible.filter((item) => favorites.has({ kind: item.kind, id: item.id })),
    [visible, favorites],
  );

  const showAll = query.trim() !== "";

  const toggleGroup = (id: string) => ide.setExplorerGroupOpen(id, !(openGroups[id] ?? true));

  const openItem = (item: ExplorerItem) => {
    ide.openTab({
      kind: item.kind,
      id: `${item.kind}:${item.id}`,
      title: item.title,
      projectId: ide.projectId,
    });
  };

  const startRename = (item: ExplorerItem) => {
    setRenamingId(item.id);
    setRenameText(item.title);
    setMenuId(null);
  };

  const saveRename = async (item: ExplorerItem) => {
    const title = renameText.trim();
    setRenamingId(null);
    if (!title || title === item.title) return;
    const ok =
      item.kind === "artifact"
        ? await renameArtifact(item.id, title, item.version)
        : await renameEntity(item.id, title, item.version);
    setNote(ok ? `Renamed to "${title}".` : "Rename failed. The list was reloaded.");
  };

  const doDuplicate = async (item: ExplorerItem) => {
    setMenuId(null);
    if (item.kind !== "artifact") return;
    // 3.4.4: documents duplicate through the documents API so the copy
    // also gets a Document row (and opens in the rich-text editor).
    if (documentIds.has(item.id)) {
      try {
        const copy = await duplicateDocument(item.id);
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${copy.artifactId}`,
          title: copy.title,
          projectId: ide.projectId,
        });
        setNote("Duplicated as a new draft document.");
      } catch {
        setNote("Duplicate failed.");
      }
      return;
    }
    // 3.6.5: canvases duplicate through the canvas API so the copy gets
    // its own Canvas row (the generic artifact copy would orphan it).
    if (item.type === "CANVAS" || item.type === "DIAGRAM") {
      try {
        const summaries = await listCanvases(ide.projectId);
        const summary = summaries.find((row) => row.artifactId === item.id);
        if (!summary) throw new Error("Canvas not found.");
        const copy = await duplicateCanvas(summary.id);
        ide.bumpDataVersion();
        ide.openTab({
          kind: "artifact",
          id: `artifact:${copy.artifactId}`,
          title: copy.title,
          projectId: ide.projectId,
        });
        setNote("Duplicated as a new canvas.");
      } catch {
        setNote("Duplicate failed.");
      }
      return;
    }
    const copyId = await duplicate(item.id);
    setNote(copyId ? "Duplicated as a new draft." : "Duplicate failed.");
  };

  const createNewDocument = async () => {
    try {
      // 3.4.5: a picked template instantiates server-side (variables
      // substituted, block ids assigned); otherwise blank by type.
      const created = selectedTemplate
        ? await instantiateTemplate(selectedTemplate.id, {
            projectId: ide.projectId,
            variables: templateVars,
          })
        : await createDocument(ide.projectId, {
            documentType: newDocType,
            title: `Untitled ${newDocType.replace(/_/g, " ")}`,
          });
      ide.bumpDataVersion();
      ide.openTab({
        kind: "artifact",
        id: `artifact:${created.artifactId}`,
        title: created.title,
        projectId: ide.projectId,
      });
      setNote(`Created document "${created.title}".`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Create document failed.");
    }
  };

  const doArchive = async (item: ExplorerItem) => {
    setMenuId(null);
    const ok =
      item.kind === "artifact" ? await archiveArtifact(item.id) : await archiveEntity(item.id);
    setNote(ok ? `Archived "${item.title}".` : "Archive failed.");
  };

  const doRestore = async (item: ExplorerItem) => {
    setMenuId(null);
    const ok =
      item.kind === "artifact" ? await restoreArtifact(item.id) : await restoreEntity(item.id);
    setNote(ok ? `Restored "${item.title}".` : "Restore failed.");
  };

  const onRowKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    list: ExplorerItem[],
  ) => {
    // 3.1.11: arrows, Home, and End move focus between rows.
    let next: ExplorerItem | undefined;
    if (event.key === "ArrowDown") next = list[Math.min(list.length - 1, index + 1)];
    else if (event.key === "ArrowUp") next = list[Math.max(0, index - 1)];
    else if (event.key === "Home") next = list[0];
    else if (event.key === "End") next = list[list.length - 1];
    if (!next) return;
    event.preventDefault();
    rowRefs.current.get(next.id)?.focus();
  };

  const renderRow = (item: ExplorerItem, list: ExplorerItem[], index: number, section: string) => {
    const tabId = `${item.kind}:${item.id}`;
    const active = ide.session.activeTabId === tabId;
    const isFavorite = favorites.has({ kind: item.kind, id: item.id });
    const menuKey = `${section}:${item.id}`;
    const menuOpen = menuId === menuKey;
    const renaming = renamingId === item.id;
    const ItemIcon = ITEM_ICONS[item.type] ?? File;

    return (
      <li key={item.id} className="relative">
        <div className="flex items-center gap-1" data-explorer-row>
          {renaming ? (
            <input
              aria-label={`Rename ${item.title}`}
              value={renameText}
              autoFocus
              onChange={(event) => setRenameText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveRename(item);
                if (event.key === "Escape") setRenamingId(null);
              }}
              className="min-w-0 flex-1 rounded-lg border border-outline-variant px-2 py-1 text-sm"
            />
          ) : (
            <button
              type="button"
              ref={(node) => {
                if (node) rowRefs.current.set(item.id, node);
                else rowRefs.current.delete(item.id);
              }}
              onClick={() => openItem(item)}
              onKeyDown={(event) => onRowKeyDown(event, index, list)}
              aria-current={active ? "page" : undefined}
              title={item.title}
              className={cn(
                "min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-sm",
                active
                  ? "bg-secondary-container font-medium text-on-secondary-container"
                  : "hover:bg-surface-container",
              )}
            >
              <ItemIcon
                size={13}
                aria-hidden="true"
                className="mr-1.5 inline shrink-0 align-[-2px] text-on-surface-variant"
              />
              {item.title}
              {item.status !== "ACTIVE" ? (
                <span className="ml-2 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {item.status}
                </span>
              ) : null}
            </button>
          )}
          {item.kind === "entity" && item.type === "DECISION" ? (
            <OpenInGraphButton
              entityId={item.id}
              from="Decisions"
              label="Show decision consequences"
              testId="decision-open-in-graph"
              ide={ide}
              className="shrink-0 rounded px-1 py-1 text-[11px] hover:bg-surface-container"
            />
          ) : null}
          <button
            type="button"
            aria-label={
              isFavorite ? `Remove ${item.title} from favorites` : `Add ${item.title} to favorites`
            }
            aria-pressed={isFavorite}
            onClick={() => favorites.toggle({ kind: item.kind, id: item.id })}
            className="rounded px-1 py-1 text-sm"
          >
            <Star
              size={14}
              aria-hidden="true"
              fill={isFavorite ? "currentColor" : "none"}
              className={isFavorite ? "text-warning" : "text-on-surface-variant"}
            />
          </button>
          <button
            type="button"
            aria-label={`Actions for ${item.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              setMenuId(menuOpen ? null : menuKey);
            }}
            className="rounded px-1 py-1 text-sm"
          >
            <MoreHorizontal size={15} aria-hidden="true" className="text-on-surface-variant" />
          </button>
        </div>

        {menuOpen ? (
          <div
            role="menu"
            aria-label={`Actions for ${item.title}`}
            data-explorer-menu
            className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-outline-variant bg-surface-container-lowest p-1 shadow-lg"
            style={{ borderColor: "var(--outline-variant)" }}
          >
            <button
              type="button"
              role="menuitem"
              className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
              onClick={() => {
                setMenuId(null);
                openItem(item);
              }}
            >
              Open
            </button>
            {item.status !== "ARCHIVED" ? (
              <button
                type="button"
                role="menuitem"
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                onClick={() => startRename(item)}
              >
                Rename
              </button>
            ) : null}
            {item.kind === "artifact" && item.status !== "ARCHIVED" ? (
              <button
                type="button"
                role="menuitem"
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                onClick={() => void doDuplicate(item)}
              >
                Duplicate
              </button>
            ) : null}
            {item.status !== "ARCHIVED" ? (
              <button
                type="button"
                role="menuitem"
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                onClick={() => void doArchive(item)}
              >
                Archive
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                onClick={() => void doRestore(item)}
              >
                Restore
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
              onClick={() => {
                favorites.toggle({ kind: item.kind, id: item.id });
                setMenuId(null);
              }}
            >
              {isFavorite ? "Remove from favorites" : "Add to favorites"}
            </button>
          </div>
        ) : null}
      </li>
    );
  };

  if (!ide.projectId) {
    return (
      <div>
        <p
          className="text-xs font-semibold tracking-wide"
          style={{ color: "var(--on-surface-variant)" }}
        >
          PROJECT EXPLORER
        </p>
        <p className="mt-1 text-sm">Choose a project first.</p>
      </div>
    );
  }

  const loading = artifacts.length === 0 && entities.length === 0 && !artifactError && !brainError;

  return (
    <div aria-label="Project explorer">
      <p
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        PROJECT EXPLORER
      </p>

      <label className="sr-only" htmlFor="explorer-search">
        Search in explorer
      </label>
      <input
        id="explorer-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search in explorer"
        className="mt-2 w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
      />

      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(event) => ide.setExplorerShowArchived(event.target.checked)}
        />
        Show archived
      </label>

      <div className="mt-2 flex items-center gap-2">
        <label className="sr-only" htmlFor="explorer-new-document-type">
          New document type
        </label>
        <select
          id="explorer-new-document-type"
          aria-label="New document type"
          value={newDocType}
          onChange={(event) => setNewDocType(event.target.value as DocumentType)}
          className="min-w-0 flex-1 rounded-lg border border-outline-variant px-2 py-1 text-sm"
        >
          {documentTypeSchema.options.map((option) => (
            <option key={option} value={option}>
              {option.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void createNewDocument()}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          New document
        </button>
        <button
          type="button"
          onClick={() => setGenerateOpen(true)}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          Generate with AI
        </button>
      </div>

      <CanvasCreateMenu
        projectId={ide.projectId}
        onCreated={(dto) => {
          ide.bumpDataVersion();
          ide.setExplorerGroupOpen("Canvas", true);
          ide.openTab({
            kind: "artifact",
            id: `artifact:${dto.artifactId}`,
            title: dto.title,
            projectId: ide.projectId,
          });
          setNote(`Created canvas "${dto.title}".`);
        }}
        onError={setNote}
      />

      {generateOpen ? (
        <GenerateDocumentDialog
          projectId={ide.projectId}
          templates={templates}
          onClose={() => setGenerateOpen(false)}
          onCreated={(dto) => {
            ide.bumpDataVersion();
            ide.openTab({
              kind: "artifact",
              id: `artifact:${dto.artifactId}`,
              title: dto.title,
              projectId: ide.projectId,
            });
            setGenerateOpen(false);
            setNote(`Created document "${dto.title}".`);
          }}
        />
      ) : null}

      <div className="mt-2">
        <label className="sr-only" htmlFor="explorer-document-template">
          Document template
        </label>
        <select
          id="explorer-document-template"
          aria-label="Document template"
          value={templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          className="w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
        >
          <option value="">Blank document</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
              {template.isBuiltIn ? "" : " (workspace)"}
            </option>
          ))}
        </select>
        {selectedTemplate ? (
          <div className="mt-2" aria-label="Template preview">
            <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {selectedTemplate.description}
            </p>
            <ul
              className="mt-1 list-disc pl-5 text-xs"
              style={{ color: "var(--on-surface-variant)" }}
            >
              {selectedTemplate.sections.map((section) => (
                <li key={section.heading}>{section.heading}</li>
              ))}
            </ul>
            {selectedTemplate.variables.map((variable) => (
              <div key={variable} className="mt-1">
                <label className="sr-only" htmlFor={`explorer-template-var-${variable}`}>
                  Template variable {variable}
                </label>
                <input
                  id={`explorer-template-var-${variable}`}
                  aria-label={`Template variable ${variable}`}
                  value={templateVars[variable] ?? ""}
                  onChange={(event) =>
                    setTemplateVars((prev) => ({ ...prev, [variable]: event.target.value }))
                  }
                  placeholder={variable}
                  className="w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {artifactError || brainError ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {artifactError || brainError}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="mt-2 text-sm" style={{ color: "var(--on-surface-variant)" }}>
          {note}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-3 space-y-2" aria-label="Loading explorer">
          <p className="sr-only" role="status">
            Loading explorer…
          </p>
          <div className="h-5 animate-pulse rounded" />
          <div className="h-5 animate-pulse rounded" />
          <div className="h-5 animate-pulse rounded" />
        </div>
      ) : showAll ? (
        <nav aria-label="Explorer search results" className="mt-3">
          <p
            className="text-xs font-semibold tracking-wide"
            style={{ color: "var(--on-surface-variant)" }}
          >
            SEARCH RESULTS ({visible.length})
          </p>
          {visible.length === 0 ? (
            <p className="mt-1 text-sm">No matches in this project.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {visible.map((item, index) => renderRow(item, visible, index, "search"))}
            </ul>
          )}
        </nav>
      ) : (
        <>
          <div className="mt-3">
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              FAVORITES ({favoriteItems.length})
            </p>
            {favoriteItems.length === 0 ? (
              <p className="mt-1 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No favorites yet. Use the star on a row. Favorites stay in this browser.
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {favoriteItems.map((item, index) =>
                  renderRow(item, favoriteItems, index, "favorites"),
                )}
              </ul>
            )}
          </div>

          {groups.map((group) => {
            const open = openGroups[group.id] ?? true;
            const GroupIcon = GROUP_ICONS[group.label] ?? Folder;
            return (
              <div key={group.id} className="mt-3">
                <button
                  type="button"
                  data-explorer-group={group.id}
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs font-semibold tracking-wide"
                  style={{ color: "var(--on-surface-variant)" }}
                >
                  <span className="flex items-center gap-1.5">
                    <GroupIcon size={13} aria-hidden="true" />
                    {open ? "▾" : "▸"} {group.label.toUpperCase()}
                  </span>
                  <span>{group.items.length}</span>
                </button>
                {open ? (
                  <div className="ml-3 mt-1 border-l border-outline-variant pl-2">
                    {group.label === "Product Overview" ? (
                      <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                        Project summary lives in the Overview tab.
                      </p>
                    ) : group.items.length === 0 ? (
                      <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                        Nothing here yet.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {group.items.map((item, index) =>
                          renderRow(item, group.items, index, group.id),
                        )}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}

          {recentDocuments.length > 0 ? (
            <div className="mt-3">
              <p
                className="text-xs font-semibold tracking-wide"
                style={{ color: "var(--on-surface-variant)" }}
              >
                RECENT DOCUMENTS
              </p>
              <ul className="mt-1 space-y-1">
                {recentDocuments.map((item, index) =>
                  renderRow(item, recentDocuments, index, "recent-documents"),
                )}
              </ul>
            </div>
          ) : null}

          <div className="mt-3">
            <p
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              RECENT FILES
            </p>
            {recent.length === 0 ? (
              <p className="mt-1 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No files in this project yet. Create one with the command palette (Ctrl+K).
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {recent.map((item, index) => renderRow(item, recent, index, "recent"))}
              </ul>
            )}
          </div>
        </>
      )}

      <p className="mt-4 text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Drag-and-drop folders arrive when the data model has a folder field. Groups come from record
        types today.
      </p>
    </div>
  );
}
