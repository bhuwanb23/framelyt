import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  substituteTemplateVariables,
  templateToProseMirrorDocString,
  type CreateTemplateInput,
  type DocumentDto,
  type DocumentTemplateDto,
  type DocumentType,
  type InstantiateTemplateInput,
  type TemplateSection,
  type UpdateTemplateInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "./documents.service.js";

type TemplateRow = {
  id: string;
  workspaceId: string | null;
  key: string;
  name: string;
  documentType: string;
  description: string;
  sections: string;
  variables: string;
  version: number;
  isBuiltIn: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type BuiltInSeed = {
  key: string;
  name: string;
  documentType: DocumentType;
  description: string;
  variables: string[];
  sections: TemplateSection[];
};

const h = (heading: string, guidance?: string): TemplateSection => ({
  heading,
  level: 2,
  guidance,
});

/** 3.4.5: the ten built-in product-management structures (spec §9). */
export const BUILT_IN_TEMPLATES: BuiltInSeed[] = [
  {
    key: "prd",
    name: "PRD",
    documentType: "PRD",
    description: "Problem, users, goals, scope, requirements, success.",
    variables: ["product_name"],
    sections: [
      h("Problem", "What problem are we solving, for whom, and why does it matter now?"),
      h("Users", "Who experiences this problem? Name the primary personas."),
      h("Goals", "Measurable outcomes this PRD commits to."),
      h("Scope", "In scope, out of scope, and explicit non-goals."),
      h("Requirements", "Numbered, testable requirements in priority order."),
      h("Success", "Metrics and how we will know this worked."),
    ],
  },
  {
    key: "product-brief",
    name: "Product Brief",
    documentType: "PRODUCT_BRIEF",
    description: "Opportunity, audience, solution, value.",
    variables: [],
    sections: [
      h("Opportunity", "The market or user opportunity in one paragraph."),
      h("Audience", "Who this is for and what they struggle with today."),
      h("Solution", "The proposed direction, not yet a detailed spec."),
      h("Value", "Expected user and business value, and how it is measured."),
    ],
  },
  {
    key: "feature-spec",
    name: "Feature Spec",
    documentType: "FEATURE_SPEC",
    description: "Behavior, requirements, edge cases.",
    variables: ["feature_name"],
    sections: [
      h("Behavior", "Describe the user-visible behavior end to end."),
      h("Requirements", "Testable statements, one responsibility each."),
      h("Edge cases", "Empty states, errors, permissions, and boundaries."),
    ],
  },
  {
    key: "research-report",
    name: "Research Report",
    documentType: "RESEARCH_REPORT",
    description: "Questions, methodology, findings, evidence.",
    variables: [],
    sections: [
      h("Questions", "The research questions this report answers."),
      h("Methodology", "How evidence was gathered and its limits."),
      h("Findings", "What we learned, each finding tied to evidence."),
      h("Evidence", "Quotes, data, and source links behind the findings."),
    ],
  },
  {
    key: "competitor-analysis",
    name: "Competitor Analysis",
    documentType: "COMPETITOR_ANALYSIS",
    description: "Competitors, positioning, capabilities, gaps.",
    variables: [],
    sections: [
      h("Competitors", "Who we compared against and why they matter."),
      h("Positioning", "How each competitor positions itself."),
      h("Capabilities", "Feature-by-feature capability comparison."),
      h("Gaps", "Where we win, where we lose, and what we will do about it."),
    ],
  },
  {
    key: "product-strategy",
    name: "Product Strategy",
    documentType: "PRODUCT_STRATEGY",
    description: "Vision, audience, differentiation, goals.",
    variables: [],
    sections: [
      h("Vision", "The future state we are organizing work toward."),
      h("Audience", "Who we serve first and who we deliberately do not."),
      h("Differentiation", "Why us, in one defensible paragraph."),
      h("Goals", "Medium-term objectives this strategy commits to."),
    ],
  },
  {
    key: "technical-handoff",
    name: "Technical Handoff",
    documentType: "TECHNICAL_SPEC",
    description: "Requirements, constraints, acceptance criteria.",
    variables: [],
    sections: [
      h("Requirements", "What engineering must build, stated as outcomes."),
      h("Constraints", "Platform, performance, security, and timeline limits."),
      h("Acceptance criteria", "Checkable conditions for done."),
    ],
  },
  {
    key: "release-plan",
    name: "Release Plan",
    documentType: "RELEASE_PLAN",
    description: "Scope, milestones, dependencies, risks.",
    variables: [],
    sections: [
      h("Scope", "Exactly what ships in this release."),
      h("Milestones", "Dated checkpoints from plan to launch."),
      h("Dependencies", "Teams, systems, and decisions this release waits on."),
      h("Risks", "What could slip or fail, and the mitigation."),
    ],
  },
  {
    key: "meeting-notes",
    name: "Meeting Notes",
    documentType: "MEETING_NOTES",
    description: "Discussion, decisions, actions.",
    variables: [],
    sections: [
      h("Discussion", "Topics covered, in decision order."),
      h("Decisions", "What was decided, by whom."),
      h("Actions", "Owner and due date for every follow-up."),
    ],
  },
  {
    key: "business-case",
    name: "Business Case",
    documentType: "BUSINESS_CASE",
    description: "Opportunity, costs, benefits, risks.",
    variables: ["product_name"],
    sections: [
      h("Opportunity", "The business opportunity and its rough size."),
      h("Costs", "Build, run, and opportunity costs."),
      h("Benefits", "Expected return and when it arrives."),
      h("Risks", "What could erase the return."),
    ],
  },
];

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "template";
}

/**
 * 3.4.5: Document templates. Built-ins (workspaceId null) are seeded
 * idempotently and immutable via API; workspace templates are ordinary
 * rows any member can create and any member+ can edit (version bumps).
 */
@Injectable()
export class TemplatesService implements OnModuleInit {
  constructor(
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  async onModuleInit(): Promise<void> {
    for (const seed of BUILT_IN_TEMPLATES) {
      const existing = await prisma.documentTemplate.findFirst({
        where: { key: seed.key, workspaceId: null, isBuiltIn: true },
      });
      if (!existing) {
        await prisma.documentTemplate.create({
          data: {
            workspaceId: null,
            key: seed.key,
            name: seed.name,
            documentType: seed.documentType,
            description: seed.description,
            sections: JSON.stringify(seed.sections),
            variables: JSON.stringify(seed.variables),
            version: 1,
            isBuiltIn: true,
          },
        });
      }
    }
  }

  private parseJson<T>(raw: string, fallback: T): T {
    try {
      const parsed = JSON.parse(raw) as T;
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  private toDto(row: TemplateRow): DocumentTemplateDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      key: row.key,
      name: row.name,
      documentType: row.documentType as DocumentType,
      description: row.description,
      sections: this.parseJson<TemplateSection[]>(row.sections, []),
      variables: this.parseJson<string[]>(row.variables, []),
      version: row.version,
      isBuiltIn: row.isBuiltIn,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadRow(id: string): Promise<TemplateRow> {
    const row = await prisma.documentTemplate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Template not found");
    return row;
  }

  async listTemplates(userId: string, projectId: string): Promise<DocumentTemplateDto[]> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.documentTemplate.findMany({
      where: {
        OR: [{ workspaceId: null, isBuiltIn: true }, { workspaceId: project.workspaceId }],
      },
      orderBy: [{ isBuiltIn: "desc" }, { name: "asc" }],
    });
    return rows.map((row) => this.toDto(row));
  }

  async getTemplate(userId: string, id: string): Promise<DocumentTemplateDto> {
    const row = await this.loadRow(id);
    if (row.workspaceId !== null) {
      await this.authz.assertWorkspaceAccess(userId, row.workspaceId);
    }
    return this.toDto(row);
  }

  async createTemplate(
    userId: string,
    workspaceId: string,
    input: CreateTemplateInput,
  ): Promise<DocumentTemplateDto> {
    await this.authz.assertArtifactWrite(userId, workspaceId);
    const key = input.key ?? slugify(input.name);
    const clash = await prisma.documentTemplate.findFirst({
      where: { workspaceId, key },
    });
    if (clash) {
      throw new ConflictException(`A template with key "${key}" already exists in this workspace.`);
    }
    const row = await prisma.documentTemplate.create({
      data: {
        workspaceId,
        key,
        name: input.name,
        documentType: input.documentType ?? "CUSTOM",
        description: input.description ?? "",
        sections: JSON.stringify(input.sections),
        variables: JSON.stringify(input.variables ?? []),
        version: 1,
        isBuiltIn: false,
      },
    });
    return this.toDto(row);
  }

  async updateTemplate(
    userId: string,
    id: string,
    input: UpdateTemplateInput,
  ): Promise<DocumentTemplateDto> {
    const row = await this.loadRow(id);
    if (row.isBuiltIn || row.workspaceId === null) {
      throw new ForbiddenException("Built-in templates cannot be modified.");
    }
    await this.authz.assertArtifactWrite(userId, row.workspaceId);
    const updated = await prisma.documentTemplate.update({
      where: { id },
      data: {
        name: input.name,
        documentType: input.documentType,
        description: input.description,
        sections: input.sections ? JSON.stringify(input.sections) : undefined,
        variables: input.variables ? JSON.stringify(input.variables) : undefined,
        version: { increment: 1 },
      },
    });
    return this.toDto(updated);
  }

  async instantiateTemplate(
    userId: string,
    id: string,
    input: InstantiateTemplateInput,
  ): Promise<DocumentDto> {
    const row = await this.loadRow(id);
    const { project } = await this.authz.assertProjectAccess(userId, input.projectId);
    if (row.workspaceId !== null && row.workspaceId !== project.workspaceId) {
      throw new NotFoundException("Template not found");
    }
    const variables = input.variables ?? {};
    const sections = this.parseJson<TemplateSection[]>(row.sections, []);
    const content = templateToProseMirrorDocString(sections, variables, randomUUID);
    const title = input.title ?? substituteTemplateVariables(row.name, variables);
    return this.documents.createDocument(userId, input.projectId, {
      documentType: row.documentType as DocumentType,
      title,
      content,
    });
  }
}
