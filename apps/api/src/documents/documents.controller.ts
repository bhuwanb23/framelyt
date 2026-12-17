import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createDocumentSchema,
  duplicateDocumentSchema,
  updateDocumentSchema,
  type CreateDocumentInput,
  type DocumentDto,
  type DocumentSummaryDto,
  type DuplicateDocumentInput,
  type UpdateDocumentInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { DocumentsService } from "./documents.service.js";

/**
 * 3.4.2: Document Studio routes. `:id` is the artifact id (documents are
 * addressed through their artifact, 1:1). Content/version semantics are
 * the Artifact Engine's; this controller only adds document metadata.
 */
@ApiTags("documents")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Post("projects/:id/documents")
  @ApiOperation({ summary: "Create a document (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createDocumentSchema)) body: CreateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.createDocument(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/documents")
  @ApiOperation({ summary: "List document summaries in a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentSummaryDto[]> {
    return this.documents.listDocuments(req.user?.id ?? "", id);
  }

  @Get("documents/:id")
  @ApiOperation({ summary: "Get one document with content (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentDto> {
    return this.documents.getDocument(req.user?.id ?? "", id);
  }

  @Patch("documents/:id")
  @ApiOperation({ summary: "Update title/status/content (member+; needs expectedVersion)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateDocumentSchema)) body: UpdateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.updateDocument(req.user?.id ?? "", id, body);
  }

  @Post("documents/:id/duplicate")
  @ApiOperation({ summary: "Duplicate a document as a new DRAFT (member+)" })
  duplicate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(duplicateDocumentSchema)) body: DuplicateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.duplicateDocument(req.user?.id ?? "", id, body);
  }
}
