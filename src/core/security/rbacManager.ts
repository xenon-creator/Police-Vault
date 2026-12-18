import type { RbacPermission, RbacPolicySettings, RbacRoleLevel, RbacUserEntity } from '../types';

export const RBAC_ROLE_META: Record<
  RbacRoleLevel,
  { rank: number; label: string; description: string; defaultPermissions: RbacPermission[] }
> = {
  L0_SUPER_ADMIN: {
    rank: 0,
    label: 'L0 · Platform Super Admin',
    description: 'Create organizations/tenants, appoint top admins, set global policies, audit platform.',
    defaultPermissions: [
      'VIEW',
      'CREATE',
      'EDIT',
      'EXPORT',
      'SHARE',
      'DELETE_REQUEST',
      'APPROVE',
      'MANAGE_USERS',
      'FORENSIC_ANALYZER',
      'OSINT_MODULE',
    ],
  },
  L1_DEPT_ADMIN: {
    rank: 1,
    label: 'L1 · Department / Commissionerate Admin',
    description: 'Appointed by Super Admin; manages assigned department scope and policy.',
    defaultPermissions: [
      'VIEW',
      'CREATE',
      'EDIT',
      'EXPORT',
      'SHARE',
      'DELETE_REQUEST',
      'APPROVE',
      'MANAGE_USERS',
      'FORENSIC_ANALYZER',
      'OSINT_MODULE',
    ],
  },
  L2_SENIOR_OFFICER: {
    rank: 2,
    label: 'L2 · Delegated Senior Officer (ACP / DCP)',
    description: 'Only when explicitly appointed; can invite/approve officers within granted permissions.',
    defaultPermissions: ['VIEW', 'CREATE', 'EDIT', 'EXPORT', 'SHARE', 'DELETE_REQUEST', 'APPROVE', 'MANAGE_USERS', 'FORENSIC_ANALYZER'],
  },
  L3_STATION_ADMIN: {
    rank: 3,
    label: 'L3 · Station / Unit Admin',
    description: 'Manages users and approved templates within assigned station/unit scope.',
    defaultPermissions: ['VIEW', 'CREATE', 'EDIT', 'EXPORT', 'SHARE', 'APPROVE', 'MANAGE_USERS'],
  },
  L4_OFFICER: {
    rank: 4,
    label: 'L4 · Duty Officer / Staff',
    description: 'Standard field & station officer: scan, DOCX, cases, evidence, registers.',
    defaultPermissions: ['VIEW', 'CREATE', 'EDIT', 'EXPORT', 'SHARE', 'FORENSIC_ANALYZER'],
  },
  L5_AUDITOR: {
    rank: 5,
    label: 'L5 · Auditor / Read-Only Reviewer',
    description: 'Inspect permitted records and audit chain without modifying evidence or users.',
    defaultPermissions: ['VIEW'],
  },
};

export const ALL_RBAC_PERMISSIONS: RbacPermission[] = [
  'VIEW',
  'CREATE',
  'EDIT',
  'EXPORT',
  'SHARE',
  'DELETE_REQUEST',
  'APPROVE',
  'MANAGE_USERS',
  'FORENSIC_ANALYZER',
  'OSINT_MODULE',
];

export const DEFAULT_RBAC_POLICY: RbacPolicySettings = {
  mfaRequired: false,
  allowExport: true,
  allowDeviceTransfer: true,
  retentionDays: 3650,
  offlineOnlyMode: true,
};

export function buildDefaultRbacUsers(officerName: string, station: string): RbacUserEntity[] {
  const now = Date.now();
  return [
    {
      userId: 'usr_super_admin',
      name: 'Mayank (CODELANCER Super Admin)',
      badgeOrId: 'CL-SA-001',
      roleLevel: 'L0_SUPER_ADMIN',
      department: 'Platform Governance',
      commissionerate: 'All Tenants',
      station: 'Platform Core',
      permissions: [...RBAC_ROLE_META.L0_SUPER_ADMIN.defaultPermissions],
      assignedCaseIds: [],
      status: 'ACTIVE',
      grantedBy: 'SYSTEM_BOOTSTRAP',
      expiresAt: null,
      createdAt: now,
    },
    {
      userId: 'usr_primary_officer',
      name: officerName || 'Duty Officer',
      badgeOrId: 'STN-OFF-101',
      roleLevel: 'L4_OFFICER',
      department: 'State Police',
      commissionerate: 'HQ Commissionerate',
      station: station || 'Station Unit-01',
      permissions: [...RBAC_ROLE_META.L4_OFFICER.defaultPermissions],
      assignedCaseIds: [],
      status: 'ACTIVE',
      grantedBy: 'L3_STATION_ADMIN',
      expiresAt: null,
      createdAt: now,
    },
    {
      userId: 'usr_auditor_ro',
      name: 'Station Audit Reviewer',
      badgeOrId: 'AUD-501',
      roleLevel: 'L5_AUDITOR',
      department: 'State Police',
      commissionerate: 'HQ Commissionerate',
      station: station || 'Station Unit-01',
      permissions: [...RBAC_ROLE_META.L5_AUDITOR.defaultPermissions],
      assignedCaseIds: [],
      status: 'ACTIVE',
      grantedBy: 'L1_DEPT_ADMIN',
      expiresAt: null,
      createdAt: now,
    },
  ];
}

export function canDelegateRole(actorRole: RbacRoleLevel, targetRole: RbacRoleLevel): boolean {
  const actorRank = RBAC_ROLE_META[actorRole].rank;
  const targetRank = RBAC_ROLE_META[targetRole].rank;
  if (actorRank >= 4) return false; // L4 & L5 cannot manage users
  // Delegation ceiling: cannot grant privileges higher than or equal to own unless L0
  if (actorRole === 'L0_SUPER_ADMIN') return true;
  return targetRank > actorRank;
}

export function hasRbacPermission(
  roleLevel: RbacRoleLevel,
  activeUser: RbacUserEntity | undefined,
  permission: RbacPermission,
  policy: RbacPolicySettings,
): boolean {
  if (activeUser && activeUser.status !== 'ACTIVE') return false;
  if (activeUser?.expiresAt && activeUser.expiresAt < Date.now()) return false;
  if (permission === 'EXPORT' && !policy.allowExport && roleLevel !== 'L0_SUPER_ADMIN') return false;
  if (permission === 'OSINT_MODULE' && policy.offlineOnlyMode && roleLevel !== 'L0_SUPER_ADMIN') {
    // Allowed to open case research notes workspace, external lookups remain blocked offline
  }
  const perms = activeUser?.permissions ?? RBAC_ROLE_META[roleLevel].defaultPermissions;
  return perms.includes(permission);
}
