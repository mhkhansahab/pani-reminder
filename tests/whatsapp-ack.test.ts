import { MessageAck } from "whatsapp-web.js";
import { describe, expect, it } from "vitest";
import { waitForServerAcknowledgement } from "../src/whatsapp/real-adapter";

describe("WhatsApp send acknowledgement", () => {
  it("does not report success while WhatsApp still marks the message pending", async () => {
    const pending = {
      ack: MessageAck.ACK_PENDING,
      async reload() {
        return this;
      }
    };

    await expect(
      waitForServerAcknowledgement(pending, {
        attempts: 2,
        delayMs: 0,
        sleep: async () => undefined
      })
    ).rejects.toThrow("whatsapp_ack_timeout");
  });

  it("succeeds after WhatsApp acknowledges the message at its server", async () => {
    const acknowledged = {
      ack: MessageAck.ACK_SERVER,
      async reload() {
        return this;
      }
    };
    const pending = {
      ack: MessageAck.ACK_PENDING,
      async reload() {
        return acknowledged;
      }
    };

    await expect(
      waitForServerAcknowledgement(pending, {
        attempts: 2,
        delayMs: 0,
        sleep: async () => undefined
      })
    ).resolves.toBeUndefined();
  });
});
