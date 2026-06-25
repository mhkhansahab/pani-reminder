import { EventEmitter } from "node:events";
import type { Client } from "whatsapp-web.js";
import { describe, expect, it, vi } from "vitest";
import { RealWhatsAppAdapter } from "../src/whatsapp/real-adapter";
import { silentLogger } from "./helpers";

describe("WhatsApp adapter shutdown", () => {
  it("detaches navigation injection and does not reconnect during intentional shutdown", async () => {
    const events = new EventEmitter();
    const initialize = vi.fn(async () => undefined);
    const destroy = vi.fn(async () => {
      events.emit("disconnected", "NAVIGATION");
    });
    const removeAllListeners = vi.fn();
    const client = Object.assign(events, {
      initialize,
      destroy,
      pupPage: { removeAllListeners }
    }) as unknown as Client;
    const adapter = new RealWhatsAppAdapter({
      sessionDir: "/tmp/test-session",
      showQr: false,
      logger: silentLogger(),
      client
    });
    const states: string[] = [];
    adapter.onState(async (state) => {
      states.push(state);
    });

    await adapter.destroy();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(removeAllListeners).toHaveBeenCalledWith("framenavigated");
    expect(destroy).toHaveBeenCalledOnce();
    expect(initialize).not.toHaveBeenCalled();
    expect(states).not.toContain("disconnected");
  });
});
