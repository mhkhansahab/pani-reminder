import notifier from "node-notifier";
import type { Clock } from "../core/clock";
import type { ConnectionState } from "../domain/types";
import type { Repository } from "../db/repository";

export interface DesktopNotifier {
  connectionProblem(state: ConnectionState): void;
}

export class MacDesktopNotifier implements DesktopNotifier {
  constructor(
    private readonly repository: Repository,
    private readonly clock: Clock
  ) {}

  connectionProblem(state: ConnectionState): void {
    const key = `notification:${state}`;
    const previous = this.repository.getState(key);
    if (previous && this.clock.now().getTime() - new Date(previous).getTime() < 6 * 60 * 60_000) {
      return;
    }
    notifier.notify({
      title: "Pani Reminder",
      message:
        state === "auth_failed"
          ? "WhatsApp authentication expired. Run the local auth command and scan a new QR code."
          : state === "qr_required"
            ? "WhatsApp needs a QR scan. Stop the service, run the local auth command, and link the device."
          : "WhatsApp is disconnected. Water updates and reminders are paused.",
      sound: true
    });
    this.repository.setState(key, this.clock.now().toISOString());
  }
}
