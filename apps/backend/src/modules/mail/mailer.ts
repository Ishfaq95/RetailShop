import nodemailer from "nodemailer";
import type { Env } from "../../config/env.js";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export interface Mailer {
  isConfigured(): boolean;
  send(message: MailMessage): Promise<void>;
}

export class MemoryMailer implements Mailer {
  readonly messages: MailMessage[] = [];

  isConfigured() {
    return true;
  }

  async send(message: MailMessage) {
    this.messages.push(message);
  }
}

export class GmailMailer implements Mailer {
  constructor(private readonly env: Env) {}

  isConfigured() {
    return Boolean(this.env.GMAIL_USER && this.env.GMAIL_APP_PASSWORD);
  }

  async send(message: MailMessage) {
    if (!this.env.GMAIL_USER || !this.env.GMAIL_APP_PASSWORD) {
      throw new Error("Gmail is not configured");
    }

    const transport = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: this.env.GMAIL_USER,
        pass: this.env.GMAIL_APP_PASSWORD,
      },
    });

    await transport.sendMail({
      from: this.env.GMAIL_USER,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}

export function createMailer(env: Env): Mailer {
  if (env.NODE_ENV === "test") return new MemoryMailer();
  return new GmailMailer(env);
}
