import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createFromArtifactRequestSchema,
  createTaskRequestSchema,
  taskSourceLinkSchema,
  transitionTaskRequestSchema,
  updateTaskRequestSchema,
  type CreateFromArtifactRequest,
  type CreateTaskRequest,
  type TaskActivityDto,
  type TaskCommentDto,
  type TaskDto,
  type TaskSourceLink,
  type TransitionTaskRequest,
  type UpdateTaskRequest,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { TasksService } from "./tasks.service.js";

/**
 * Stage 3.10: Execution Studio task routes.
 * Project-scoped routes use the project id; `:id` is the task id.
 * All routes require auth (401) and project access (outsider 404,
 * viewer 403 on writes).
 */
@ApiTags("tasks")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class TasksController {
  constructor(@Inject(TasksService) private readonly tasks: TasksService) {}

  @Post("projects/:projectId/tasks")
  @ApiOperation({ summary: "Create a task (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createTaskRequestSchema)) body: CreateTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.createTask(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/from-artifact")
  @ApiOperation({ summary: "Create a task from an existing artifact (member+)" })
  createFromArtifact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createFromArtifactRequestSchema))
    body: CreateFromArtifactRequest,
  ): Promise<TaskDto> {
    return this.tasks.createFromArtifact(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks")
  @ApiOperation({ summary: "List tasks in a project" })
  list(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("status") status?: string,
    @Query("kind") kind?: string,
    @Query("archived") archived?: string,
    @Query("parentId") parentId?: string,
  ): Promise<TaskDto[]> {
    return this.tasks.listTasks(req.user?.id ?? "", projectId, {
      status,
      kind,
      archived,
      parentId,
    });
  }

  @Get("tasks/:id")
  @ApiOperation({ summary: "Get a task" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.getTask(req.user?.id ?? "", id);
  }

  @Patch("tasks/:id")
  @ApiOperation({ summary: "Update a task with optimistic version check (member+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateTaskRequestSchema)) body: UpdateTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.updateTask(req.user?.id ?? "", id, body);
  }

  @Post("tasks/:id/transition")
  @ApiOperation({ summary: "Transition task status (member+)" })
  transition(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(transitionTaskRequestSchema)) body: TransitionTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.transitionTask(req.user?.id ?? "", id, body);
  }

  @Post("tasks/:id/archive")
  @ApiOperation({ summary: "Archive a task (member+)" })
  archive(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.archiveTask(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/restore")
  @ApiOperation({ summary: "Restore an archived task (member+)" })
  restore(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.restoreTask(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/source-links")
  @ApiOperation({ summary: "Link a source artifact to a task (member+)" })
  linkSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(taskSourceLinkSchema)) body: TaskSourceLink,
  ): Promise<TaskDto> {
    return this.tasks.linkSource(req.user?.id ?? "", id, body);
  }

  @Delete("tasks/:id/source-links")
  @ApiOperation({ summary: "Unlink a source artifact from a task (member+)" })
  unlinkSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(taskSourceLinkSchema)) body: TaskSourceLink,
  ): Promise<TaskDto> {
    return this.tasks.unlinkSource(req.user?.id ?? "", id, body);
  }

  @Get("tasks/:id/history")
  @ApiOperation({ summary: "Task activity history" })
  history(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskActivityDto[]> {
    return this.tasks.getHistory(req.user?.id ?? "", id);
  }

  @Get("tasks/:id/comments")
  @ApiOperation({ summary: "List task comments" })
  comments(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskCommentDto[]> {
    return this.tasks.listComments(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/comments")
  @ApiOperation({ summary: "Add a task comment (member+)" })
  addComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body() body: { body?: string },
  ): Promise<TaskCommentDto> {
    return this.tasks.addComment(req.user?.id ?? "", id, body?.body ?? "");
  }
}
