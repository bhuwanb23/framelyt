import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { prisma } from "@onesource/database";
import { ResearchMonitorService } from "./monitor.service.js";
import { isMonitorDue } from "./monitor-policy.js";

/**
 * 3.5.19 in-process scheduler.
 *
 * A bounded 60-second tick (unref'd so it never keeps the process alive)
 * finds due monitors — enabled, frequency elapsed — and runs their checks one
 * at a time under a concurrency guard. Durable state lives on the monitor
 * rows, so a restart simply resumes the same schedule; no Redis/BullMQ.
 * Per-monitor failures are recorded on the row by the service; the scheduler
 * itself never throws.
 */
@Injectable()
export class ResearchMonitorScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ResearchMonitorScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(@Inject(ResearchMonitorService) private readonly monitors: ResearchMonitorService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One scheduler pass. Exported for tests; safe to call concurrently. */
  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const rows = await prisma.researchMonitor.findMany({
        where: { enabled: true },
        orderBy: { lastCheckedAt: "asc" },
        take: 20,
        select: { id: true, enabled: true, frequencyMinutes: true, lastCheckedAt: true },
      });
      const due = rows.filter((r) => isMonitorDue(r, now));
      let ran = 0;
      for (const monitor of due) {
        try {
          await this.monitors.runCheck(monitor.id);
          ran++;
        } catch (err) {
          this.logger.warn(
            `monitor check failed id=${monitor.id} reason=${err instanceof Error ? err.message : "unknown"}`,
          );
        }
      }
      return ran;
    } finally {
      this.running = false;
    }
  }
}
