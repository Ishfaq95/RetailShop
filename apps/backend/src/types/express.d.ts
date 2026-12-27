import type { PublicUser } from "@retail/shared";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      rawBody?: Buffer;
      auth?: {
        userId: string;
        sessionId: string;
        user: PublicUser;
      };
      tenant?: {
        businessId: string;
        membershipId: string;
        permissions: string[];
        allowedBranchIds: string[];
        businessStatus: string;
      };
    }
  }
}

export {};
