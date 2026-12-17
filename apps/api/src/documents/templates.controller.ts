import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createTemplateSchema,
  instantiateTemplateSchema,
  updateTemplateSchema,
  type CreateTemplateInput,
  type DocumentDto,
  type DocumentTemplateDto,
  type InstantiateTemplateInput,
  type UpdateTemplateInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { TemplatesService } from "./templates.service.js";

/**
 * 3.4.5: Document template routes. Built-ins (workspaceId null) are
 * seeded, read-only structures; workspace templates are member-owned.
 */
@ApiTags("documents")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class TemplatesController {
  constructor(@Inject(TemplatesService) private readonly templates: TemplatesService) {}

  @Get("projects/:id/templates")
  @ApiOperation({ summary: "List built-in + workspace templates for a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentTemplateDto[]> {
    return this.templates.listTemplates(req.user?.id ?? "", id);
  }

  @Get("templates/:id")
  @ApiOperation({ summary: "Get one template (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentTemplateDto> {
    return this.templates.getTemplate(req.user?.id ?? "", id);
  }

  @Post("workspaces/:id/templates")
  @ApiOperation({ summary: "Create a workspace template (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createTemplateSchema)) body: CreateTemplateInput,
  ): Promise<DocumentTemplateDto> {
    return this.templates.createTemplate(req.user?.id ?? "", id, body);
  }

  @Patch("templates/:id")
  @ApiOperation({ summary: "Update a workspace template (member+; built-ins are read-only)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateTemplateSchema)) body: UpdateTemplateInput,
  ): Promise<DocumentTemplateDto> {
    return this.templates.updateTemplate(req.user?.id ?? "", id, body);
  }

  @Post("templates/:id/instantiate")
  @ApiOperation({ summary: "Create a document from a template (member+)" })
  instantiate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(instantiateTemplateSchema)) body: InstantiateTemplateInput,
  ): Promise<DocumentDto> {
    return this.templates.instantiateTemplate(req.user?.id ?? "", id, body);
  }
}
