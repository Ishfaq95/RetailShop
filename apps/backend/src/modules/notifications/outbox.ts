import { randomUUID } from "node:crypto";
import type { ClientSession } from "mongoose";
import { OutboxEventModel } from "./notification.models.js";

export type OutboxInput = {
  businessId: string;
  type: string;
  payload: Record<string, unknown>;
};

export async function recordOutbox(input: OutboxInput, session?: ClientSession) {
  const [created] = await OutboxEventModel.create(
    [
      {
        eventId: randomUUID(),
        businessId: input.businessId,
        type: input.type,
        payload: input.payload,
        status: "pending",
        attempts: 0,
        availableAt: new Date(),
      },
    ],
    session ? { session } : {},
  );
  return created;
}
