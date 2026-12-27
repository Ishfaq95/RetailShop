export type PushMessage = {
  title: string;
  body: string;
  deepLink?: string;
  data: Record<string, string>;
};

export interface PushProvider {
  readonly provider: string;
  send(token: string, message: PushMessage): Promise<void>;
}

export class SandboxPushProvider implements PushProvider {
  readonly provider = "sandbox";
  readonly sent: Array<{ token: string; message: PushMessage }> = [];

  async send(token: string, message: PushMessage) {
    if (token.startsWith("fail:")) {
      throw new Error("Sandbox push provider rejected the device token");
    }
    this.sent.push({ token, message });
  }
}

export class UnconfiguredPushProvider implements PushProvider {
  readonly provider = "unconfigured";

  async send() {
    throw new Error("No push provider is configured");
  }
}

export function createPushProvider(nodeEnv: string): PushProvider {
  if (nodeEnv === "production") return new UnconfiguredPushProvider();
  return new SandboxPushProvider();
}
