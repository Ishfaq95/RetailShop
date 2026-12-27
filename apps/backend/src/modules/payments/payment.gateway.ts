import { createHmac, timingSafeEqual } from "node:crypto";
import { ErrorCode } from "@retail/shared";
import type { Env } from "../../config/env.js";
import { AppError } from "../../http/appError.js";

export type GatewayIntent = {
  provider: string;
  providerPaymentId: string;
};

export interface PaymentGateway {
  readonly provider: string;
  createIntent(paymentId: string, amountMinor: number): Promise<GatewayIntent>;
  verifyWebhook(rawBody: Buffer, signature: string | undefined): boolean;
}

export class UnconfiguredPaymentGateway implements PaymentGateway {
  readonly provider = "none";

  async createIntent(): Promise<GatewayIntent> {
    throw new AppError(ErrorCode.CONFLICT, "No payment gateway is configured");
  }

  verifyWebhook(): boolean {
    return false;
  }
}

export class SandboxPaymentGateway implements PaymentGateway {
  readonly provider = "sandbox";

  constructor(private readonly secret: string) {}

  async createIntent(paymentId: string): Promise<GatewayIntent> {
    return { provider: this.provider, providerPaymentId: `sandbox_${paymentId}` };
  }

  verifyWebhook(rawBody: Buffer, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = createHmac("sha256", this.secret).update(rawBody).digest("hex");
    const actual = Buffer.from(signature);
    const wanted = Buffer.from(expected);
    return actual.length === wanted.length && timingSafeEqual(actual, wanted);
  }
}

export function createPaymentGateway(env: Env): PaymentGateway {
  if (env.NODE_ENV === "production" && !env.PAYMENT_WEBHOOK_SECRET) {
    return new UnconfiguredPaymentGateway();
  }
  const secret = env.PAYMENT_WEBHOOK_SECRET ?? "sandbox-webhook-secret-not-for-production";
  return new SandboxPaymentGateway(secret);
}
