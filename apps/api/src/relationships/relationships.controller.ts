import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createRelationshipSchema,
  type CreateRelationshipInput,
  type EntityTrace,
  type RelationshipDto,
  type TraceNode,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { RelationshipsService } from "./relationships.service.js";

@ApiTags("relationships")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RelationshipsController {
  constructor(@Inject(RelationshipsService) private readonly graph: RelationshipsService) {}

  @Post("entities/:id/relationships")
  @ApiOperation({ summary: "Create a relationship from this entity (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createRelationshipSchema)) body: CreateRelationshipInput,
  ): Promise<RelationshipDto> {
    return this.graph.createRelationship(req.user?.id ?? "", id, body);
  }

  @Delete("relationships/:id")
  @ApiOperation({ summary: "Remove a relationship (member+)" })
  remove(@Req() req: AuthedRequest, @Param("id") id: string): Promise<{ removed: true }> {
    return this.graph.removeRelationship(req.user?.id ?? "", id);
  }

  @Get("entities/:id/relationships/outgoing")
  @ApiOperation({ summary: "Outgoing relationships (member only)" })
  outgoing(@Req() req: AuthedRequest, @Param("id") id: string): Promise<RelationshipDto[]> {
    return this.graph.listOutgoing(req.user?.id ?? "", id);
  }

  @Get("entities/:id/relationships/incoming")
  @ApiOperation({ summary: "Incoming relationships (member only)" })
  incoming(@Req() req: AuthedRequest, @Param("id") id: string): Promise<RelationshipDto[]> {
    return this.graph.listIncoming(req.user?.id ?? "", id);
  }

  @Get("entities/:id/dependencies")
  @ApiOperation({ summary: "Transitive DEPENDS_ON downstream (member only)" })
  dependencies(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TraceNode[]> {
    return this.graph.dependencies(req.user?.id ?? "", id);
  }

  @Get("entities/:id/dependents")
  @ApiOperation({ summary: "Transitive DEPENDS_ON upstream (member only)" })
  dependents(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TraceNode[]> {
    return this.graph.dependents(req.user?.id ?? "", id);
  }

  @Get("entities/:id/trace")
  @ApiOperation({ summary: "Full upstream and downstream trace (member only)" })
  trace(@Req() req: AuthedRequest, @Param("id") id: string): Promise<EntityTrace> {
    return this.graph.trace(req.user?.id ?? "", id);
  }
}
