import { NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";

// Stage 3.8.4/3.8.5: load plain source text for AI extraction/generation.
// Every loader validates the source belongs to the project (404 otherwise,
// leak-safe). Text extraction is deliberately simple string harvesting:
// ProseMirror "text" nodes for documents, "text" fields for canvas JSON.

export interface LoadedSource {
  text: string;
  location: string;
}

const MAX_CHARS = 12000;

function harvestText(value: unknown, depth: number, out: string[]): void {
  if (depth > 14 || out.length > 400) return;
  if (typeof value === "string") return;
  if (Array.isArray(value)) {
    for (const item of value) harvestText(item, depth + 1, out);
    return;
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.text === "string" && obj.text.trim()) out.push(obj.text.trim());
    for (const [key, v] of Object.entries(obj)) {
      if (key === "text") continue;
      harvestText(v, depth + 1, out);
    }
  }
}

export function extractTextFromJson(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const parts: string[] = [];
    harvestText(parsed, 0, parts);
    return parts.join("\n").slice(0, MAX_CHARS);
  } catch {
    return trimmed.slice(0, MAX_CHARS);
  }
}

async function latestArtifactText(artifactId: string, fallbackContent: string): Promise<string> {
  if (fallbackContent.trim()) return extractTextFromJson(fallbackContent);
  const revision = await prisma.artifactRevision.findFirst({
    where: { artifactId },
    orderBy: { version: "desc" },
  });
  return revision ? extractTextFromJson(revision.content) : "";
}

export async function loadDocumentText(
  projectId: string,
  artifactId: string,
): Promise<LoadedSource> {
  const artifact = await prisma.artifact.findUnique({ where: { id: artifactId } });
  if (!artifact || artifact.projectId !== projectId) {
    throw new NotFoundException("Document not found in this project");
  }
  const content = (artifact as unknown as { content?: string }).content ?? "";
  return {
    text: await latestArtifactText(artifact.id, content),
    location: artifact.title,
  };
}

export async function loadCanvasText(projectId: string, artifactId: string): Promise<LoadedSource> {
  const canvas = await prisma.canvas.findFirst({ where: { artifactId } });
  if (!canvas) throw new NotFoundException("Canvas not found in this project");
  const artifact = await prisma.artifact.findUnique({ where: { id: artifactId } });
  if (!artifact || artifact.projectId !== projectId) {
    throw new NotFoundException("Canvas not found in this project");
  }
  const content = (artifact as unknown as { content?: string }).content ?? "";
  return {
    text: await latestArtifactText(artifact.id, content),
    location: artifact.title,
  };
}

export async function loadConceptText(projectId: string, conceptId: string): Promise<LoadedSource> {
  const concept = await prisma.concept.findUnique({ where: { id: conceptId } });
  if (!concept) throw new NotFoundException("Concept not found in this project");
  const idea = await prisma.idea.findUnique({ where: { id: concept.ideaId } });
  if (!idea || idea.projectId !== projectId) {
    throw new NotFoundException("Concept not found in this project");
  }
  const asArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  const lines = [
    `Idea: ${idea.title}`,
    idea.rawDescription,
    `Concept: ${concept.title}`,
    `Problem: ${concept.problem}`,
    concept.targetUsers ? `Target users: ${concept.targetUsers}` : "",
    `Solution: ${concept.solution}`,
    concept.valueProposition ? `Value proposition: ${concept.valueProposition}` : "",
    asArray(concept.capabilities).length
      ? `Capabilities: ${asArray(concept.capabilities).join("; ")}`
      : "",
  ].filter(Boolean);
  return { text: lines.join("\n").slice(0, MAX_CHARS), location: `Concept: ${concept.title}` };
}

export async function loadIdeaText(projectId: string, ideaId: string): Promise<LoadedSource> {
  const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
  if (!idea || idea.projectId !== projectId) {
    throw new NotFoundException("Idea not found in this project");
  }
  const lines = [
    `Idea: ${idea.title}`,
    idea.rawDescription,
    idea.problemArea ? `Problem area: ${idea.problemArea}` : "",
    idea.targetAudience ? `Target audience: ${idea.targetAudience}` : "",
  ].filter(Boolean);
  return { text: lines.join("\n").slice(0, MAX_CHARS), location: `Idea: ${idea.title}` };
}

export async function loadResearchText(
  projectId: string,
  sessionId: string,
): Promise<LoadedSource> {
  const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
  if (!session || session.projectId !== projectId) {
    throw new NotFoundException("Research session not found in this project");
  }
  const findings = await prisma.researchFinding.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" },
    take: 30,
  });
  const lines = [
    `Research question: ${session.question}`,
    ...findings.map((f) => `- [${f.status}] ${f.statement}${f.notes ? ` (${f.notes})` : ""}`),
  ];
  return { text: lines.join("\n").slice(0, MAX_CHARS), location: `Research: ${session.title}` };
}
