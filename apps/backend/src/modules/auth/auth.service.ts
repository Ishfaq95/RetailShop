import { ErrorCode, type AuthSessionResponse, type PublicUser } from "@retail/shared";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import {
  createOpaqueToken,
  createOtp,
  hashPassword,
  hashToken,
  signAccessToken,
  verifyPassword,
} from "./auth.crypto.js";
import { toPublicUser } from "./auth.mapper.js";
import { PasswordResetModel } from "./passwordReset.model.js";
import { SessionModel } from "./session.model.js";
import { UserModel, type UserDocument } from "./user.model.js";
import type { Mailer } from "../mail/mailer.js";

type IdentityLookup = {
  email?: string;
  phone?: string;
};

export class AuthService {
  constructor(
    private readonly env: Env,
    private readonly mailer: Mailer,
  ) {}

  async register(input: {
    name: string;
    email?: string;
    phone?: string;
    password: string;
    deviceInfo?: string;
  }): Promise<AuthSessionResponse> {
    const existing = await this.findByIdentity(input);
    if (existing) {
      throw new AppError(ErrorCode.CONFLICT, "An account with this email or phone already exists");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await UserModel.create({
      name: input.name,
      passwordHash,
      ...(input.email ? { email: input.email } : {}),
      ...(input.phone ? { phone: input.phone } : {}),
    });

    return this.issueSession(user, input.deviceInfo);
  }

  async login(input: {
    email?: string;
    phone?: string;
    password: string;
    deviceInfo?: string;
  }): Promise<AuthSessionResponse> {
    const user = await this.findByIdentity(input);
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Invalid email, phone, or password");
    }
    if (user.status !== "active") {
      throw new AppError(ErrorCode.FORBIDDEN, "This account is disabled");
    }

    return this.issueSession(user, input.deviceInfo);
  }

  async refresh(refreshToken: string, deviceInfo?: string): Promise<AuthSessionResponse> {
    const current = await SessionModel.findOne({ refreshTokenHash: hashToken(refreshToken) });
    if (!current || current.revokedAt || current.expiresAt.getTime() <= Date.now()) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Refresh token is invalid or expired");
    }

    const user = await UserModel.findById(current.userId);
    if (!user || user.status !== "active") {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Refresh token is invalid or expired");
    }

    return withTransaction(async (session) => {
      const next = await this.createSession(user, deviceInfo, session, current.activeBusinessId?.toString());
      current.revokedAt = new Date();
      current.replacedBySessionId = next.sessionId;
      await current.save({ session });
      return next.response;
    });
  }

  async logout(params: { sessionId?: string | undefined; refreshToken?: string | undefined }) {
    if (params.refreshToken) {
      await SessionModel.updateOne(
        { refreshTokenHash: hashToken(params.refreshToken), revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
      );
    }

    if (params.sessionId) {
      await SessionModel.updateOne(
        { _id: params.sessionId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
      );
    }
  }

  async getMe(userId: string): Promise<{ user: PublicUser; customer: boolean }> {
    const user = await UserModel.findById(userId);
    if (!user || user.status !== "active") {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
    }

    return {
      user: toPublicUser(user),
      customer: true,
    };
  }

  async requestPasswordReset(input: IdentityLookup) {
    if (!this.mailer.isConfigured()) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Password reset email is not configured");
    }

    const user = await this.findByIdentity(input);
    if (!user || user.status !== "active" || !user.email) {
      return { accepted: true as const };
    }

    const otp = createOtp();
    await PasswordResetModel.updateMany(
      { userId: user._id, usedAt: { $exists: false } },
      { $set: { usedAt: new Date() } },
    );
    await PasswordResetModel.create({
      userId: user._id,
      tokenHash: hashToken(`${user._id.toString()}:${otp}`),
      expiresAt: new Date(Date.now() + this.env.PASSWORD_RESET_TTL_SECONDS * 1000),
    });

    const minutes = Math.max(1, Math.round(this.env.PASSWORD_RESET_TTL_SECONDS / 60));
    try {
      await this.mailer.send({
        to: user.email,
        subject: "Your password reset OTP",
        text: `Your password reset OTP is ${otp}. It expires in ${minutes} minutes. If you did not request this, you can ignore this email.`,
      });
    } catch {
      // Keep the public response the same so a mail failure does not reveal whether the account exists.
    }

    return { accepted: true as const };
  }

  async resetPassword(email: string, otp: string, password: string) {
    const user = await UserModel.findOne({ email: email.toLowerCase() });
    if (!user || user.status !== "active") {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "OTP is invalid or expired");
    }

    const reset = await PasswordResetModel.findOne({
      userId: user._id,
      tokenHash: hashToken(`${user._id.toString()}:${otp}`),
    });
    if (!reset || reset.usedAt || reset.expiresAt.getTime() <= Date.now()) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "OTP is invalid or expired");
    }

    const passwordHash = await hashPassword(password);
    await withTransaction(async (session) => {
      await UserModel.updateOne({ _id: reset.userId }, { $set: { passwordHash } }, { session });
      reset.usedAt = new Date();
      await reset.save({ session });
      await SessionModel.updateMany(
        { userId: reset.userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        { session },
      );
    });
  }

  async authenticateAccessToken(token: string) {
    let payload: { userId: string; sessionId: string };
    try {
      const { verifyAccessToken } = await import("./auth.crypto.js");
      payload = verifyAccessToken(token, this.env.JWT_ACCESS_SECRET);
    } catch {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
    }

    const session = await SessionModel.findById(payload.sessionId);
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
    }
    if (session.userId.toString() !== payload.userId) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
    }

    const user = await UserModel.findById(payload.userId);
    if (!user || user.status !== "active") {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
    }

    return {
      userId: user._id.toString(),
      sessionId: session._id.toString(),
      user: toPublicUser(user),
    };
  }

  private async findByIdentity(input: IdentityLookup) {
    if (input.email) {
      return UserModel.findOne({ email: input.email });
    }
    if (input.phone) {
      return UserModel.findOne({ phone: input.phone });
    }
    return null;
  }

  private async issueSession(user: UserDocument, deviceInfo?: string) {
    const created = await this.createSession(user, deviceInfo);
    return created.response;
  }

  private async createSession(
    user: UserDocument,
    deviceInfo: string | undefined,
    session?: import("mongoose").ClientSession,
    activeBusinessId?: string,
  ) {
    const refreshToken = createOpaqueToken();
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_SECONDS * 1000);
    const sessionDoc = {
      userId: user._id,
      refreshTokenHash: hashToken(refreshToken),
      expiresAt,
      ...(deviceInfo ? { deviceInfo } : {}),
      ...(activeBusinessId ? { activeBusinessId } : {}),
    };
    const createdSessions = session
      ? await SessionModel.create([sessionDoc], { session })
      : await SessionModel.create([sessionDoc]);
    const created = createdSessions[0];

    if (!created) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create session");
    }

    const response: AuthSessionResponse = {
      user: toPublicUser(user),
      tokens: {
        accessToken: signAccessToken(
          { userId: user._id.toString(), sessionId: created._id.toString() },
          this.env.JWT_ACCESS_SECRET,
          this.env.ACCESS_TOKEN_TTL_SECONDS,
        ),
        refreshToken,
        tokenType: "Bearer",
        expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
      },
    };

    return { sessionId: created._id, response };
  }
}
