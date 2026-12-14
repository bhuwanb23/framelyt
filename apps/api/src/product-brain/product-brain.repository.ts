import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";

/**
 * Phase 2.2.5: repository interface boundary.
 * The service depends on this interface. The Prisma implementation is the only store today.
 */
export interface ProductBrainRepository {
  createEntity(data: {
    workspaceId: string;
    projectId: string;
    type: string;
    title: string;
    status: string;
    payloadJson: string;
    createdBy: string;
    updatedBy: string;
  }): Promise<EntityRow>;
  findEntityById(id: string): Promise<EntityRow | null>;
  listEntities(filter: {
    projectId: string;
    type?: string;
    status?: string;
    includeArchived?: boolean;
    limit: number;
    offset: number;
  }): Promise<EntityRow[]>;
  updateEntityVersioned(
    id: string,
    expectedVersion: number,
    data: {
      title?: string;
      status?: string;
      payloadJson?: string;
      archivedAt?: Date | null;
      updatedBy: string;
    },
  ): Promise<EntityRow | null>;
  createSourceReference(data: {
    entityId: string;
    sourceId?: string | null;
    sourceLocation: string;
    excerpt?: string | null;
    verificationStatus: string;
    retrievedAt?: Date | null;
    createdBy: string;
  }): Promise<SourceRefRow>;
  listSourceReferences(entityId: string): Promise<SourceRefRow[]>;
  findSourceReference(id: string): Promise<SourceRefRow | null>;
  updateSourceReference(
    id: string,
    data: {
      sourceLocation?: string;
      excerpt?: string | null;
      verificationStatus?: string;
      retrievedAt?: Date | null;
    },
  ): Promise<SourceRefRow>;
}

export interface EntityRow {
  id: string;
  workspaceId: string;
  projectId: string;
  type: string;
  title: string;
  status: string;
  version: number;
  payloadJson: string;
  createdBy: string;
  updatedBy: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceRefRow {
  id: string;
  entityId: string;
  sourceId: string | null;
  sourceLocation: string;
  excerpt: string | null;
  verificationStatus: string;
  retrievedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaProductBrainRepository implements ProductBrainRepository {
  async createEntity(
    data: Parameters<ProductBrainRepository["createEntity"]>[0],
  ): Promise<EntityRow> {
    return prisma.productEntity.create({ data });
  }

  async findEntityById(id: string): Promise<EntityRow | null> {
    return prisma.productEntity.findUnique({ where: { id } });
  }

  async listEntities(
    filter: Parameters<ProductBrainRepository["listEntities"]>[0],
  ): Promise<EntityRow[]> {
    return prisma.productEntity.findMany({
      where: {
        projectId: filter.projectId,
        ...(filter.type ? { type: filter.type } : {}),
        ...(filter.status
          ? { status: filter.status }
          : filter.includeArchived
            ? {}
            : { status: { not: "ARCHIVED" } }),
      },
      orderBy: { createdAt: "asc" },
      take: filter.limit,
      skip: filter.offset,
    });
  }

  async updateEntityVersioned(
    id: string,
    expectedVersion: number,
    data: Parameters<ProductBrainRepository["updateEntityVersioned"]>[2],
  ): Promise<EntityRow | null> {
    const updated = await prisma.productEntity.updateMany({
      where: { id, version: expectedVersion },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.payloadJson !== undefined ? { payloadJson: data.payloadJson } : {}),
        ...(data.archivedAt !== undefined ? { archivedAt: data.archivedAt } : {}),
        version: { increment: 1 },
        updatedBy: data.updatedBy,
      },
    });
    if (updated.count === 0) return null;
    return prisma.productEntity.findUnique({ where: { id } });
  }

  async createSourceReference(
    data: Parameters<ProductBrainRepository["createSourceReference"]>[0],
  ): Promise<SourceRefRow> {
    return prisma.sourceReference.create({ data });
  }

  async listSourceReferences(entityId: string): Promise<SourceRefRow[]> {
    return prisma.sourceReference.findMany({
      where: { entityId },
      orderBy: { createdAt: "asc" },
    });
  }

  async findSourceReference(id: string): Promise<SourceRefRow | null> {
    return prisma.sourceReference.findUnique({ where: { id } });
  }

  async updateSourceReference(
    id: string,
    data: Parameters<ProductBrainRepository["updateSourceReference"]>[1],
  ): Promise<SourceRefRow> {
    return prisma.sourceReference.update({ where: { id }, data });
  }
}

export const PRODUCT_BRAIN_REPOSITORY = "PRODUCT_BRAIN_REPOSITORY";

export function productBrainRepositoryProvider() {
  return {
    provide: PRODUCT_BRAIN_REPOSITORY,
    useClass: PrismaProductBrainRepository,
  };
}

export function injectRepository(target: object, key: string | symbol): void {
  Inject(PRODUCT_BRAIN_REPOSITORY)(target, key);
}
