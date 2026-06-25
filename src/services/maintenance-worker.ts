import { DateTime } from "luxon";
import type { Clock } from "../core/clock";
import type { Repository } from "../db/repository";

export class MaintenanceWorker {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repository: Repository,
    private readonly clock: Clock
  ) {}

  run(): { cleared: number; deletedReviews: number } {
    return this.repository.cleanupRetention();
  }

  start(): void {
    this.run();
    this.scheduleNext();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private scheduleNext(): void {
    const now = DateTime.fromJSDate(this.clock.now()).setZone("Asia/Karachi");
    let next = now.set({ hour: 3, minute: 15, second: 0, millisecond: 0 });
    if (next <= now) next = next.plus({ days: 1 });
    this.timer = setTimeout(() => {
      this.run();
      this.scheduleNext();
    }, next.toMillis() - now.toMillis());
    this.timer.unref();
  }
}
