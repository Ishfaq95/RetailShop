import type { Env } from "../../config/env.js";
import type { Logger } from "../../config/logger.js";
import { hashPassword } from "../auth/auth.crypto.js";
import { UserModel } from "../auth/user.model.js";

export async function bootstrapPlatformAdmin(env: Env, logger: Logger) {
  if (!env.PLATFORM_ADMIN_EMAIL || !env.PLATFORM_ADMIN_PASSWORD) {
    return;
  }

  const email = env.PLATFORM_ADMIN_EMAIL.toLowerCase();
  const existing = await UserModel.findOne({ email });
  if (existing) {
    if (existing.platformRole !== "platform_admin") {
      existing.platformRole = "platform_admin";
      await existing.save();
    }
    return;
  }

  await UserModel.create({
    name: env.PLATFORM_ADMIN_NAME,
    email,
    passwordHash: await hashPassword(env.PLATFORM_ADMIN_PASSWORD),
    platformRole: "platform_admin",
  });
  logger.info({ email }, "Platform administrator is ready");
}
