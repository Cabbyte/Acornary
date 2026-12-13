import { betterAuth } from 'better-auth';
import { passkey } from '@better-auth/passkey';
import { APIError } from 'better-auth/api';
import { accountsPlugin } from './accounts.js';
import { activeUser, legacyContext, oauthMembership, tokenContext } from './memberships.js';
import { jwt } from 'better-auth/plugins';
import { mcp } from '@better-auth/mcp';
import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import type { RuntimeConfig } from './config.js';
import { pool } from './db.js';
import type { Context } from './service.js';
import { terminalPrefix, terminalRefreshSeconds } from '../../../packages/contracts/src/terminal.js';

export const inventoryScopes = ['inventory:read', 'inventory:write'] as const;
type Cloud = Extract<RuntimeConfig, { mode: 'cloud' }>;

// The provider caps resource TTLs at its instance default. Use the higher ceiling
// only for the configured native client's single-resource PKCE/refresh exchange.
// The provider still authenticates the grant and checks its resource binding.
export function isTerminalExchange(config: Cloud, body: string) {
  if (!config.terminal?.clientId) return false;
  const form = new URLSearchParams(body);
  const single = (key: string) => (form.getAll(key).length === 1 ? form.get(key) : null);
  const grant = single('grant_type');
  return (
    (grant === 'authorization_code' || grant === 'refresh_token') &&
    single('client_id') === config.terminal.clientId &&
    single('resource') === config.origin + terminalPrefix &&
    !form.has('client_assertion') &&
    !form.has('client_secret')
  );
}

export function createAuth(config: Cloud, exchange: 'default' | 'terminal' = 'default') {
  return betterAuth({
    appName: 'Acornary',
    baseURL: config.origin,
    basePath: '/api/auth',
    secret: config.secret,
    database: pool,
    logger: { disabled: true },
    trustedOrigins: [config.origin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      requireEmailVerification: true,
    },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    advanced: { useSecureCookies: true, ipAddress: { ipAddressHeaders: ['x-real-ip'] } },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: { '/sign-in/email': { window: 60, max: 5 } },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await activeUser(session.userId);
            if (!user || !user.emailVerified) return false;
          },
        },
      },
    },
    plugins: [
      jwt(),
      accountsPlugin(config),
      passkey({
        rpID: new URL(config.origin).hostname,
        rpName: '松仓',
        origin: config.origin,
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        authentication: {
          afterVerification: async ({ verification }) => {
            if (!verification.authenticationInfo.userVerified) throw new APIError('UNAUTHORIZED');
          },
        },
      }),
      mcp({
        resource: config.resource,
        // Merge updates the previous 30-day seed without enabling disabled resources.
        resourceSeedMode: exchange === 'terminal' ? 'merge' : 'insertOnly',
        resources: [
          {
            identifier: config.origin + terminalPrefix,
            allowedScopes: ['openid', 'offline_access', ...inventoryScopes],
            accessTokenTtl: 300,
            refreshTokenTtl: terminalRefreshSeconds,
          },
        ],
        loginPage: '/login',
        consentPage: '/consent',
        scopes: ['openid', 'profile', 'email', 'offline_access', ...inventoryScopes],
        grantTypes: ['authorization_code', 'refresh_token'],
        accessTokenExpiresIn: 300,
        refreshTokenExpiresIn: exchange === 'terminal' ? terminalRefreshSeconds : 30 * 24 * 60 * 60,
        refreshTokenReuseInterval: 0,
        allowDynamicClientRegistration: false,
        allowUnauthenticatedClientRegistration: false,
        clientPrivileges: async () => false,
        postLogin: {
          page: '/choose-household',
          shouldRedirect: async ({ session, user }) =>
            !(await oauthMembership(session.id, user.id)),
          consentReferenceId: async ({ session, user }) => {
            const member = await oauthMembership(session.id, user.id);
            const account = await activeUser(user.id);
            if (!member || !account) throw new APIError('FORBIDDEN');
            return `${member.id}:${account.auth_version}`;
          },
        },
        customAccessTokenClaims: async ({ user, referenceId }) => {
          const context = user && (await tokenContext(user.id, referenceId));
          if (!context) throw new APIError('FORBIDDEN');
          return { acornary_reference: referenceId ?? `member_${user!.id}:0` };
        },
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: 'mcp-2026-07-28' }),
    ],
  });
}
export type Auth = ReturnType<typeof createAuth>;

// Compatibility for operational tooling and pre-migration owner tokens.
export const ownerContext = legacyContext;
