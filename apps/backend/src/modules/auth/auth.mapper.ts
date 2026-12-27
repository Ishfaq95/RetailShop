import type { PublicUser } from "@retail/shared";
import type { UserDocument } from "./user.model.js";

export function toPublicUser(user: UserDocument): PublicUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email ?? null,
    phone: user.phone ?? null,
    status: user.status,
    platformRole: user.platformRole,
  };
}
