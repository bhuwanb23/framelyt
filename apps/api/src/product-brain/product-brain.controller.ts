import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createEntitySchema,
  createSourceReferenceSchema,
  updateEntitySchema,
  updateSourceReferenceSchema,
  type CreateEntityInput,
  type CreateSourceReferenceInput,
  type ProductEntityDto,
  type SourceReferenceDto,
  type UpdateEntityInput,
  type UpdateSourceReferenceInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ProductBrainService } from "./product-brain.service.js";

@ApiTags("product-brain")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ProductBrainController {
  constructor(@Inject(ProductBrainService) private readonly brain: ProductBrainService) {}

  @Post("projects/:projectId/entities")
  @ApiOperation({ summary: "Create a Product Brain entity (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createEntitySchema)) body: CreateEntityInput,
  ): Promise<ProductEntityDto> {
    return this.brain.createEntity(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/entities")
  @ApiOperation({ summary: "List entities in a project (member only)" })
  list(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("type") type?: string,
    @Query("status") status?: string,
    @Query("includeArchived") includeArchived?: string,
  ): Promise<ProductEntityDto[]> {
    return this.brain.listEntities(req.user?.id ?? "", projectId, {
      type,
      status,
      includeArchived: includeArchived === "true",
    });
  }

  @Get("entities/:id")
  @ApiOperation({ summary: "Get one entity (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProductEntityDto> {
    return this.brain.getEntity(req.user?.id ?? "", id);
  }

  @Patch("entities/:id")
  @ApiOperation({ summary: "Update entity (member+; needs expectedVersion)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateEntitySchema)) body: UpdateEntityInput,
  ): Promise<ProductEntityDto> {
    return this.brain.updateEntity(req.user?.id ?? "", id, body);
  }

  @Post("entities/:id/archive")
  @ApiOperation({ summary: "Archive entity (member+)" })
  archive(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProductEntityDto> {
    return this.brain.archiveEntity(req.user?.id ?? "", id);
  }

  @Post("entities/:id/restore")
  @ApiOperation({ summary: "Restore archived entity to ACTIVE (member+)" })
  restore(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProductEntityDto> {
    return this.brain.restoreEntity(req.user?.id ?? "", id);
  }

  @Get("entities/:id/sources")
  @ApiOperation({ summary: "List source references for an entity (member only)" })
  listSources(@Req() req: AuthedRequest, @Param("id") id: string): Promise<SourceReferenceDto[]> {
    return this.brain.listSources(req.user?.id ?? "", id);
  }

  @Post("entities/:id/sources")
  @ApiOperation({ summary: "Attach a source reference (member+)" })
  attachSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createSourceReferenceSchema)) body: CreateSourceReferenceInput,
  ): Promise<SourceReferenceDto> {
    return this.brain.attachSource(req.user?.id ?? "", id, body);
  }

  @Patch("entities/:id/sources/:sourceRefId")
  @ApiOperation({ summary: "Verify or correct a source reference (member+)" })
  updateSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("sourceRefId") sourceRefId: string,
    @Body(new ZodValidationPipe(updateSourceReferenceSchema)) body: UpdateSourceReferenceInput,
  ): Promise<SourceReferenceDto> {
    return this.brain.updateSource(req.user?.id ?? "", id, sourceRefId, body);
  }
}
