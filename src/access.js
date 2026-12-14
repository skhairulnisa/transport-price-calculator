/**
 * Team & User Access management (RBAC + Invite Link generator).
 */

const ACCESS_STORAGE_KEY = 'haulrate_team_access_v1';

export const ROLES = {
  owner: {
    id: 'owner',
    label: 'Owner / Admin',
    badgeClass: 'role-owner',
    description: 'Full access: edit RM/km rate card, custom prices, quotes & invite team.',
    permissions: {
      canEditRates: true,
      canCustomPrice: true,
      canManageTeam: true,
      canSaveQuotes: true,
    },
  },
  dispatcher: {
    id: 'dispatcher',
    label: 'Dispatcher / Sales',
    badgeClass: 'role-dispatcher',
    description: 'Calculate quotes, add custom charges, save & share quotes. Rate card is read-only.',
    permissions: {
      canEditRates: false,
      canCustomPrice: true,
      canManageTeam: false,
      canSaveQuotes: true,
    },
  },
  viewer: {
    id: 'viewer',
    label: 'Customer / Viewer',
    badgeClass: 'role-viewer',
    description: 'Estimate lorry delivery prices & copy quotes. Rate card & team settings hidden.',
    permissions: {
      canEditRates: false,
      canCustomPrice: false,
      canManageTeam: false,
      canSaveQuotes: false,
    },
  },
};

function createDefaultAccessState() {
  const ownerId = 'usr-owner-1';
  return {
    currentUserId: ownerId,
    members: [
      {
        id: ownerId,
        name: 'Business Owner',
        contact: 'admin@coldtruckexpress.my',
        role: 'owner',
        status: 'active',
        invitedAt: new Date().toISOString(),
        inviteCode: 'OWNER-ADMIN',
      },
    ],
  };
}

export function loadAccessState() {
  try {
    const raw = localStorage.getItem(ACCESS_STORAGE_KEY);
    if (!raw) return createDefaultAccessState();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
      return createDefaultAccessState();
    }
    const validCurrent = parsed.members.some((m) => m.id === parsed.currentUserId)
      ? parsed.currentUserId
      : parsed.members[0].id;
    return {
      currentUserId: validCurrent,
      members: parsed.members,
    };
  } catch {
    return createDefaultAccessState();
  }
}

export function saveAccessState(state) {
  localStorage.setItem(ACCESS_STORAGE_KEY, JSON.stringify(state));
}

export function getCurrentUser(accessState) {
  return (
    accessState.members.find((m) => m.id === accessState.currentUserId) ||
    accessState.members[0]
  );
}

export function getUserPermissions(user) {
  const roleDef = ROLES[user?.role] || ROLES.viewer;
  if (user?.status === 'suspended') {
    return {
      canEditRates: false,
      canCustomPrice: false,
      canManageTeam: false,
      canSaveQuotes: false,
    };
  }
  return roleDef.permissions;
}

export function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'HR-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function buildInviteUrl(member, companyName = 'ColdTruck Express', publicBaseUrl = '') {
  const payload = {
    name: member.name,
    email: member.email || member.contact,
    contact: member.contact || member.email,
    role: member.role,
    code: member.inviteCode || member.invite_code,
    company: companyName,
  };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const base =
    publicBaseUrl || `${window.location.origin}${window.location.pathname}`;
  return `${base}#invite=${encoded}`;
}

export function parseInviteFromHash(hashStr = window.location.hash) {
  if (!hashStr || !hashStr.startsWith('#invite=')) return null;
  try {
    const encoded = hashStr.slice('#invite='.length);
    const json = decodeURIComponent(escape(atob(encoded)));
    const parsed = JSON.parse(json);
    if (!parsed?.name || !parsed?.role || !ROLES[parsed.role]) return null;
    return parsed;
  } catch {
    return null;
  }
}
