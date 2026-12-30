import type { Options, Store } from "express-rate-limit";
import { Schema, model } from "mongoose";

const rateLimitSchema = new Schema(
  {
    _id: { type: String, required: true },
    hits: { type: Number, required: true },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false },
);
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitModel = model("RateLimit", rateLimitSchema);

// Shared hit counter so limits hold across serverless instances.
export class MongoRateLimitStore implements Store {
  localKeys = false;
  private windowMs = 60_000;

  constructor(readonly prefix: string) {}

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  async increment(key: string) {
    const now = new Date();
    const active = { $gt: ["$resetAt", now] };
    const row = await RateLimitModel.collection.findOneAndUpdate(
      { _id: `${this.prefix}:${key}` as never },
      [
        {
          $set: {
            hits: { $cond: [active, { $add: ["$hits", 1] }, 1] },
            resetAt: { $cond: [active, "$resetAt", new Date(now.getTime() + this.windowMs)] },
          },
        },
      ],
      { upsert: true, returnDocument: "after" },
    );
    if (!row) throw new Error("Unable to record rate limit");
    return { totalHits: row.hits as number, resetTime: row.resetAt as Date };
  }

  async decrement(key: string) {
    await RateLimitModel.updateOne({ _id: `${this.prefix}:${key}`, hits: { $gt: 0 } }, { $inc: { hits: -1 } });
  }

  async resetKey(key: string) {
    await RateLimitModel.deleteOne({ _id: `${this.prefix}:${key}` });
  }
}
