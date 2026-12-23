# 103 — Task Creation & Capture (3.10.4)

## Capture paths

- **Manual quick-create** (existing studio input) + **templates**: shared `TASK_TEMPLATES` (feature, bug-fix, testing, documentation, research, release) fill type/acceptance criteria/estimate when the user doesn't override. Studio gained a template select; the server applies the same fill (never trust the client to have applied it).
- **Create-from-artifact** `POST /projects/:projectId/tasks/from-artifact`: validates the source row exists _in this project_ before linking — REQUIREMENT/DECISION/PRODUCT_ENTITY (ProductEntity), PRD (Document PRD), DOCUMENT (Artifact), RESEARCH_FINDING (via session project), CONVERSATION (ChatConversation), CANVAS_ELEMENT (Canvas). Default title derives from the source. The saved `sourceLinks` entry is the navigable link back.

## Duplicate guard

`findDuplicate`: an open (non-archived, not DONE/CANCELLED) task with the same normalized title **and** an overlapping source link blocks capture with 409 naming the existing `TASK-NNN` key. Applies to both manual create (when links supplied) and from-artifact.

## Gates proven

API test `Subphase 3.10.4`: capture from requirement (title + link + template criteria), re-capture → 409, bogus source → 400, `bug-fix` template fills BUG_FIX + "Reproduced" criterion, viewer capture → 403.
