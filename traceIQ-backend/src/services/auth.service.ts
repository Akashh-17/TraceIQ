import { AppError } from '../middlewares/errorHandler';
import { userRepository } from '../models/user.repository';
import { tenantRepository } from '../models/tenant.repository';
import { refreshSessionRepository } from '../models/refreshSession.repository';
import { prisma } from '../config/prisma';
import { hashPassword, verifyPassword } from '../utils/password.utils';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../utils/jwt.utils';
import { RegisterUserDto, LoginUserDto, SignupDto } from '../types/auth.types';
import { rolePermissionsMap } from '../types/rbac.types';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { hashApiKey } from '../utils/hash.utils';
import { isDemoAccount } from '../utils/demo-account';
import { env } from '../config/env';

/**
 * Hashes a refresh token for safe database storage.
 * We use SHA-256 for refresh tokens because it's fast. 
 * bcrypt is too slow for verifying tokens on every refresh request.
 */
const hashRefreshToken = (token: string): string => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

class AuthService {
  /**
   * Registers a new user.
   */
  async register(data: RegisterUserDto, role: 'VIEWER' | 'ANALYST' | 'AUDITOR' | 'TENANT_ADMIN' = 'VIEWER') {
    const existingUser = await userRepository.findByEmail(data.email);
    if (existingUser) {
      throw new AppError('Email already in use', 400);
    }

    const passwordHash = await hashPassword(data.password);
    const newUser = await userRepository.createWithRole(data.email, passwordHash, data.tenantId, role);

    return {
      id: newUser.id,
      email: newUser.email,
      tenantId: newUser.tenantId,
      role: newUser.role,
    };
  }

  /**
   * Authenticates a user and creates a new session.
   */
  async login(data: LoginUserDto, deviceName?: string) {
    const user = await userRepository.findByEmail(data.email);
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const isMatch = await verifyPassword(data.password, user.password);
    if (!isMatch) {
      throw new AppError('Invalid email or password', 401);
    }

    const userPermissions = rolePermissionsMap[user.role] || [];

    // Generate Access Token (15m)
    const accessToken = generateAccessToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      permissions: userPermissions,
    });

    // Generate Refresh Token (30d)
    const refreshToken = generateRefreshToken(user.id);
    const hashedToken = hashRefreshToken(refreshToken);

    // Save Refresh Session to Database
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30 days from now

    await refreshSessionRepository.createSession(
      user.id,
      hashedToken,
      expiresAt,
      deviceName
    );

    return {
      accessToken,
      refreshToken, // Controller will put this in an HttpOnly cookie
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        hasCompletedOnboarding: user.hasCompletedOnboarding,
      },
    };
  }

  /**
   * Refreshes an access token using a valid refresh token (Token Rotation).
   */
  async refreshToken(oldRefreshToken: string, deviceName?: string) {
    // 1. Verify token mathematically
    let payload;
    try {
      payload = verifyRefreshToken(oldRefreshToken);
    } catch (error) {
      throw new AppError('Invalid or expired refresh token', 401);
    }

    // 2. Find the token in the database
    const hashedOldToken = hashRefreshToken(oldRefreshToken);
    const session = await refreshSessionRepository.findByHashedToken(hashedOldToken);

    if (!session) {
      throw new AppError('Refresh session not found', 401);
    }

    // 3. Check if revoked
    if (session.revokedAt) {
      throw new AppError('Refresh session has been revoked', 401);
    }

    // 4. Check if expired in DB (just to be safe, though jwt.verify should catch this)
    if (session.expiresAt < new Date()) {
      throw new AppError('Refresh session expired', 401);
    }

    // 5. Fetch user to generate new Access Token
    const user = await userRepository.findById(payload.userId);
    if (!user) {
      throw new AppError('User not found', 401);
    }

    const userPermissions = rolePermissionsMap[user.role] || [];

    // 6. Generate NEW Access Token
    const newAccessToken = generateAccessToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      permissions: userPermissions,
    });

    // 7. Generate NEW Refresh Token (Token Rotation)
    const newRefreshToken = generateRefreshToken(user.id);
    const hashedNewToken = hashRefreshToken(newRefreshToken);

    const newExpiresAt = new Date();
    newExpiresAt.setDate(newExpiresAt.getDate() + 30);

    // 8. Update session in DB
    await refreshSessionRepository.updateSessionToken(session.id, hashedNewToken, newExpiresAt);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken, // Will be set in new cookie
      // Read fresh from the database, so a role changed by an admin reaches the
      // dashboard on the next refresh instead of only after signing in again.
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        hasCompletedOnboarding: user.hasCompletedOnboarding,
      },
    };
  }

  /**
   * Revokes a specific refresh session (Logout).
   */
  async logout(refreshToken: string) {
    const hashedToken = hashRefreshToken(refreshToken);
    const session = await refreshSessionRepository.findByHashedToken(hashedToken);
    
    if (session) {
      await refreshSessionRepository.revokeSession(session.id);
    }
  }

  /**
   * Revokes all refresh sessions for a user.
   */
  async logoutAll(userId: string) {
    // Signing out "everywhere" on the shared demo account would log out every other visitor.
    const user = await userRepository.findById(userId);
    if (user && isDemoAccount(user.email, env.demoUserEmail)) {
      throw new AppError('The demo account is shared, so it cannot sign out everywhere.', 403);
    }
    await refreshSessionRepository.revokeAllUserSessions(userId);
  }

  /**
   * Changes a user's password after verifying their current one.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await userRepository.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    // Every visitor of the live demo shares this account; a changed password would lock the rest out.
    if (isDemoAccount(user.email, env.demoUserEmail)) {
      throw new AppError('The demo account is shared, so its password cannot be changed.', 403);
    }

    const isMatch = await verifyPassword(currentPassword, user.password);
    if (!isMatch) throw new AppError('Current password is incorrect', 400);

    const newHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: { password: newHash },
    });
  }

  /**
   * Creates a brand new tenant + first TENANT_ADMIN user + login session in one transaction.
   * Returns a full auth session so the user lands on the dashboard immediately.
   * The raw API key is returned once here — it's never retrievable again.
   */
  async signup(data: SignupDto, deviceName?: string) {
    // 1. Prevent duplicate emails across all tenants
    const existingUser = await userRepository.findByEmail(data.email);
    if (existingUser) {
      throw new AppError('An account with this email already exists', 400);
    }

    // 2. Generate a unique raw API key for the new tenant
    // Format: tk_live_<32 random hex chars>
    const rawApiKey = `tk_live_${crypto.randomBytes(16).toString('hex')}`;

    // Slow work (bcrypt) happens before the transaction, so it isn't held open.
    const passwordHash = await hashPassword(data.password);

    // 3–5. Create the tenant, its first TENANT_ADMIN user and the login session in ONE
    // transaction: either all three rows are saved, or none are. Without this, a
    // failure half-way (e.g. the user insert) would leave an empty tenant behind.
    let result;
    try {
      result = await prisma.$transaction(async tx => {
        const tenant = await tx.tenant.create({
          data: {
            name: data.companyName,
            apiKey: hashApiKey(rawApiKey), // only the hash is stored
            ...(data.timeZone && { timeZone: data.timeZone }),
          },
        });

        const user = await tx.user.create({
          data: { email: data.email, password: passwordHash, tenantId: tenant.id, role: 'TENANT_ADMIN' },
        });

        const refreshToken = generateRefreshToken(user.id);
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 30);

        await tx.refreshSession.create({
          data: { userId: user.id, hashedToken: hashRefreshToken(refreshToken), expiresAt, deviceName },
        });

        return { tenant, user, refreshToken };
      });
    } catch (err) {
      // Two signups with the same email at the same moment both pass the check in
      // step 1; the database's unique constraint stops the second one here (P2002).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError('An account with this email already exists', 400);
      }
      throw err;
    }

    const { tenant, user, refreshToken } = result;

    // Issue the access token (same as login)
    const userPermissions = rolePermissionsMap[user.role] || [];

    const accessToken = generateAccessToken({
      userId: user.id,
      tenantId: tenant.id,
      role: user.role,
      permissions: userPermissions,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        // Shown once so the user can configure their backend integration
        apiKey: rawApiKey,
      },
    };
  }
}

export const authService = new AuthService();
