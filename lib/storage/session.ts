import type { DemoUsername, PortalType, TabSession } from '@/types/drishti';

const SESSION_STORAGE_KEY = 'drishti_tab_session_v1';

export interface DemoAccountSpec {
  username: DemoUsername;
  password: string;
  portal: PortalType;
  displayName: string;
  destination: '/owner' | '/finder';
}

export const DEMO_ACCOUNTS: Record<DemoUsername, DemoAccountSpec> = {
  user1: {
    username: 'user1',
    password: 'demo123',
    portal: 'owner',
    displayName: 'User 1 (Lost Item Owner)',
    destination: '/owner',
  },
  user2: {
    username: 'user2',
    password: 'demo123',
    portal: 'finder',
    displayName: 'User 2 (Found Item Reporter)',
    destination: '/finder',
  },
};

export function authenticateDemoCredentials(
  usernameInput: string,
  passwordInput: string,
  requiredPortal?: PortalType
): { ok: true; session: TabSession } | { ok: false; error: string } {
  const normalized = usernameInput.trim().toLowerCase();
  if (normalized !== 'user1' && normalized !== 'user2') {
    return {
      ok: false,
      error: 'Invalid demo username. Use "user1" for Owner Portal or "user2" for Finder Portal.',
    };
  }

  const account = DEMO_ACCOUNTS[normalized];
  if (requiredPortal && account.portal !== requiredPortal) {
    return {
      ok: false,
      error: `Account "${account.username}" belongs to the ${
        account.portal === 'owner' ? 'User 1 (Owner)' : 'User 2 (Finder)'
      } portal.`,
    };
  }

  if (passwordInput !== account.password) {
    return {
      ok: false,
      error: 'Incorrect demo password (public demo password is "demo123").',
    };
  }

  return {
    ok: true,
    session: {
      portal: account.portal,
      username: account.username,
      displayName: account.displayName,
      loggedInAt: new Date().toISOString(),
    },
  };
}

export function getTabSession(): TabSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TabSession>;
    if (
      (parsed.portal === 'owner' || parsed.portal === 'finder') &&
      (parsed.username === 'user1' || parsed.username === 'user2') &&
      typeof parsed.displayName === 'string' &&
      typeof parsed.loggedInAt === 'string'
    ) {
      return parsed as TabSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function setTabSession(session: TabSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage restriction
  }
}

export function clearTabSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function quickLoginForPortal(portal: PortalType): TabSession {
  const account = portal === 'owner' ? DEMO_ACCOUNTS.user1 : DEMO_ACCOUNTS.user2;
  const session: TabSession = {
    portal: account.portal,
    username: account.username,
    displayName: account.displayName,
    loggedInAt: new Date().toISOString(),
  };
  setTabSession(session);
  return session;
}
