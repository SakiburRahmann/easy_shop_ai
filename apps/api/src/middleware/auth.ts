import type { Context, MiddlewareHandler } from 'hono';
import type { UserRole } from '@easyshop/shared';
import { getAuthCache } from '../lib/auth-cache.js';
import { ApiError } from '../lib/errors.js';
import { isValidUuid } from '../lib/security.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv, AuthUser } from '../lib/types.js';

export const requestContext: MiddlewareHandler<AppEnv> = async (c, next) => {
  const requestId = c.req.header('X-Request-Id') || crypto.randomUUID();
  c.set('requestId', requestId);
  c.set('guestToken', c.req.header('X-Guest-Token') || null);
  c.set('user', null);
  c.set('userId', null);
  c.set('jwt', null);

  const authHeader = c.req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && token !== 'null' && token !== 'undefined') {
      // Short-TTL cache: skip the two Supabase round-trips (getUser + profile)
      // for tokens seen in the last 30s. Auth changes propagate within TTL.
      const cache = getAuthCache();
      const cached = await cache.get(token);
      if (cached) {
        c.set('user', cached);
        c.set('userId', cached.id);
        c.set('jwt', token);
      } else {
        try {
          const admin = createAdminClient(c.env);
          const { data, error } = await admin.auth.getUser(token);
          if (!error && data.user) {
          const { data: profile } = await admin
            .from('profiles')
            .select('id, email, role, full_name, avatar_url')
            .eq('id', data.user.id)
            .maybeSingle();

          const userRole: UserRole =
            profile?.role === 'seller' || profile?.role === 'super_admin'
              ? profile.role
              : 'customer';

          const authUser: AuthUser = {
            id: data.user.id,
            email: profile?.email || data.user.email || '',
            role: userRole,
            fullName:
              profile?.full_name ||
              (typeof data.user.user_metadata?.full_name === 'string'
                ? data.user.user_metadata.full_name
                : ''),
            avatarUrl: profile?.avatar_url ?? null,
          };

          if (!profile) {
            await admin.from('profiles').upsert(
              {
                id: data.user.id,
                email: authUser.email,
                full_name: authUser.fullName,
                role: 'customer',
              },
              { onConflict: 'id' }
            );
          }

          c.set('user', authUser);
          c.set('userId', authUser.id);
          c.set('jwt', token);
          await cache.set(token, authUser);
          }
        } catch (err) {
          console.warn('[AUTH_CONTEXT]', requestId, err instanceof Error ? err.message : err);
        }
      }
    }
  }

  await next();
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('userId') || !c.get('user')) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required for this endpoint');
  }
  await next();
};

export const requireSuperAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (user.role !== 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Super-admin privileges are required');
  }
  await next();
};

export async function assertStoreOwner(c: Context<AppEnv>, storeId: string) {
  const user = c.get('user');
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (!isValidUuid(storeId)) {
    throw new ApiError(400, 'INVALID_ID', 'Invalid store ID');
  }
  const admin = createAdminClient(c.env);
  const { data: store, error } = await admin
    .from('stores')
    .select('*')
    .eq('id', storeId)
    .maybeSingle();

  if (error) {
    throw new ApiError(500, 'DB_ERROR', error.message);
  }
  if (!store) {
    throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  }
  if (store.owner_id !== user.id && user.role !== 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You do not own this store');
  }
  return store;
}
