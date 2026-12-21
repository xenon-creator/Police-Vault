import React, { useMemo, useState } from 'react';
import { Lock, Plus, ShieldCheck, Users } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  ALL_RBAC_PERMISSIONS,
  RBAC_ROLE_META,
  canDelegateRole,
} from '../core/security/rbacManager';
import type { RbacPermission, RbacRoleLevel, RbacUserEntity } from '../core/types';
import { formatUtcDisplay, newId } from '../core/timeAndId';
import {
  DisclaimerBanner,
  IosGroupedSection,
  IosSegmentedControl,
  IosSwitch,
  ModalDialog,
  SectionHeader,
} from '../components/VaultUi';

type RbacTab = 'DIRECTORY' | 'TREE_POLICY' | 'ROLE_MATRIX';

export const RbacAdminScreen: React.FC = () => {
  const {
    db,
    settings,
    activeRbacUser,
    can,
    switchActiveRbacUser,
    saveRbacUser,
    saveRbacPolicy,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<RbacTab>('DIRECTORY');
  const [showUserModal, setShowUserModal] = useState(false);
  const [uName, setUName] = useState('');
  const [uBadge, setUBadge] = useState('');
  const [uRole, setURole] = useState<RbacRoleLevel>('L4_OFFICER');
  const [uDept, setUDept] = useState('State Police');
  const [uComm, setUComm] = useState('HQ Commissionerate');
  const [uStation, setUStation] = useState(settings.officerStation || 'Station Unit-01');
  const [uPerms, setUPerms] = useState<RbacPermission[]>(RBAC_ROLE_META.L4_OFFICER.defaultPermissions);

  const actorRole = settings.officerRole;
  const canManageUsers = can('MANAGE_USERS');

  const orgTree = useMemo(() => {
    const groups = new Map<string, RbacUserEntity[]>();
    for (const u of db.rbacUsers) {
      const path = `${u.department} → ${u.commissionerate} → ${u.station}`;
      const list = groups.get(path) ?? [];
      list.push(u);
      groups.set(path, list);
    }
    return Array.from(groups.entries());
  }, [db.rbacUsers]);

  const handleOpenAddUser = () => {
    const defaultRole: RbacRoleLevel = actorRole === 'L0_SUPER_ADMIN' ? 'L1_DEPT_ADMIN' : 'L4_OFFICER';
    setUName('');
    setUBadge('');
    setURole(defaultRole);
    setUPerms([...RBAC_ROLE_META[defaultRole].defaultPermissions]);
    setShowUserModal(true);
  };

  const handleRoleSelectionChange = (nextRole: RbacRoleLevel) => {
    setURole(nextRole);
    const actorPerms = new Set(activeRbacUser?.permissions ?? RBAC_ROLE_META[actorRole].defaultPermissions);
    setUPerms(RBAC_ROLE_META[nextRole].defaultPermissions.filter((p) => actorRole === 'L0_SUPER_ADMIN' || actorPerms.has(p)));
  };

  const handleSaveNewUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      postStatus('Current role does not permit provisioning officers.');
      return;
    }
    if (!canDelegateRole(actorRole, uRole)) {
      postStatus(`Delegation ceiling blocked: ${actorRole} cannot grant ${uRole}.`);
      return;
    }
    const entity: RbacUserEntity = {
      userId: newId('usr'),
      name: uName.trim(),
      badgeOrId: uBadge.trim() || 'ID-PENDING',
      roleLevel: uRole,
      department: uDept.trim() || 'State Police',
      commissionerate: uComm.trim() || 'HQ Commissionerate',
      station: uStation.trim() || 'Station Unit-01',
      permissions: uPerms,
      assignedCaseIds: [],
      status: 'ACTIVE',
      grantedBy: activeRbacUser?.name ?? actorRole,
      expiresAt: null,
      createdAt: Date.now(),
    };
    await saveRbacUser(entity);
    setShowUserModal(false);
  };

  const toggleUserStatus = async (user: RbacUserEntity) => {
    if (!canManageUsers) {
      postStatus('Only L0–L3 admins with MANAGE_USERS may suspend or reactivate accounts.');
      return;
    }
    if (!canDelegateRole(actorRole, user.roleLevel)) {
      postStatus(`Delegation ceiling: cannot alter ${user.roleLevel} account.`);
      return;
    }
    await saveRbacUser({
      ...user,
      status: user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
    });
  };

  return (
    <div className="space-y-4">
      <DisclaimerBanner
        tone="warning"
        title="CODELANCER Platform Boundary (§46)"
        text="Super Admin (Mayank / CODELANCER) manages tenants, top admins, and global policy — never unrestricted access to department case files without explicit scoping and audit."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <IosSegmentedControl
          options={[
            { value: 'DIRECTORY', label: `Officers (${db.rbacUsers.length})` },
            { value: 'TREE_POLICY', label: 'Org Tree & Policy' },
            { value: 'ROLE_MATRIX', label: 'L0–L5 Hierarchy' },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="RBAC Admin sections"
        />

        {tab === 'DIRECTORY' && (
          <button
            type="button"
            disabled={!canManageUsers}
            onClick={handleOpenAddUser}
            className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span>Provision Officer</span>
          </button>
        )}
      </div>

      {tab === 'DIRECTORY' && (
        <div className="space-y-3">
          <SectionHeader
            title={`Active Session: ${activeRbacUser?.name ?? settings.officerDisplayName}`}
            subtitle={`Current Role: ${RBAC_ROLE_META[actorRole].label} · Permissions: ${(activeRbacUser?.permissions ?? []).join(', ')}`}
          />

          <IosGroupedSection header="Individual Officer Accounts (Switch Identity to Verify Scope)">
            {db.rbacUsers.map((u) => {
              const isCurrent = u.userId === activeRbacUser?.userId;
              return (
                <div key={u.userId} className="space-y-2 p-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-[var(--pv-text)]">{u.name}</span>
                        <span className="font-mono-tabular text-[11px] font-semibold text-[var(--pv-primary)]">
                          {u.roleLevel}
                        </span>
                        <span
                          className={`font-mono-tabular text-[11px] font-semibold ${
                            u.status === 'ACTIVE' ? 'text-[var(--pv-emerald)]' : 'text-[var(--pv-crimson)]'
                          }`}
                        >
                          · {u.status}
                        </span>
                      </div>
                      <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                        ID: {u.badgeOrId} · {u.department} / {u.station} · Granted by {u.grantedBy}
                      </div>
                      <div className="font-mono-tabular mt-1 text-[10px] text-[var(--pv-text-secondary)]">
                        Permissions: {u.permissions.join(', ')}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isCurrent || u.status !== 'ACTIVE'}
                        onClick={() => void switchActiveRbacUser(u.userId)}
                        className="ios-press min-h-[36px] rounded-[10px] bg-[var(--pv-primary-container)] px-3 py-1 text-xs font-semibold text-[var(--pv-primary)] disabled:opacity-40"
                      >
                        {isCurrent ? 'Active Identity' : 'Switch Identity'}
                      </button>
                      {u.userId !== 'usr_super_admin' && (
                        <button
                          type="button"
                          disabled={!canManageUsers || !canDelegateRole(actorRole, u.roleLevel)}
                          onClick={() => void toggleUserStatus(u)}
                          className="ios-press min-h-[36px] rounded-[10px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-semibold text-[var(--pv-text)] disabled:opacity-40"
                        >
                          {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </IosGroupedSection>
        </div>
      )}

      {tab === 'TREE_POLICY' && (
        <div className="space-y-4">
          <IosGroupedSection header="Organization Hierarchy Tree">
            {orgTree.map(([path, users]) => (
              <div key={path} className="space-y-1.5 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[var(--pv-primary)]">
                  <Users className="h-3.5 w-3.5" />
                  <span>{path}</span>
                </div>
                <div className="pl-5 text-[var(--pv-text-secondary)]">
                  {users.map((u) => `${u.name} (${u.roleLevel} · ${u.status})`).join(' · ')}
                </div>
              </div>
            ))}
          </IosGroupedSection>

          <IosGroupedSection header="Central Department Policy Controls">
            <IosSwitch
              checked={db.rbacPolicy.allowExport}
              disabled={actorRole !== 'L0_SUPER_ADMIN' && actorRole !== 'L1_DEPT_ADMIN'}
              onChange={(allowExport) => void saveRbacPolicy({ ...db.rbacPolicy, allowExport })}
              label="Allow File Exports (PDF/DOCX/CSV/XLS)"
              description="Disabling locks export actions across L1–L5 accounts"
            />
            <IosSwitch
              checked={db.rbacPolicy.allowDeviceTransfer}
              disabled={actorRole !== 'L0_SUPER_ADMIN' && actorRole !== 'L1_DEPT_ADMIN'}
              onChange={(allowDeviceTransfer) => void saveRbacPolicy({ ...db.rbacPolicy, allowDeviceTransfer })}
              label="Allow Controlled Device-to-Device .pvault Import"
              description="Controls encrypted migration package ingestion"
            />
            <IosSwitch
              checked={db.rbacPolicy.mfaRequired}
              disabled={actorRole !== 'L0_SUPER_ADMIN' && actorRole !== 'L1_DEPT_ADMIN'}
              onChange={(mfaRequired) => void saveRbacPolicy({ ...db.rbacPolicy, mfaRequired })}
              label="Require Biometric / Hardware MFA Policy"
              description="Enforced for L0–L3 administrative changes when deployed"
            />
            <IosSwitch
              checked={db.rbacPolicy.offlineOnlyMode}
              disabled={actorRole !== 'L0_SUPER_ADMIN' && actorRole !== 'L1_DEPT_ADMIN'}
              onChange={(offlineOnlyMode) => void saveRbacPolicy({ ...db.rbacPolicy, offlineOnlyMode })}
              label="Strict Offline-Only Posture"
              description="Keeps external OSINT/cloud connectors disabled at app level"
            />
          </IosGroupedSection>
        </div>
      )}

      {tab === 'ROLE_MATRIX' && (
        <IosGroupedSection header="Delegated RBAC Hierarchy (L0–L5)">
          {(Object.keys(RBAC_ROLE_META) as RbacRoleLevel[]).map((level) => {
            const meta = RBAC_ROLE_META[level];
            const delegatable = canDelegateRole(actorRole, level);
            return (
              <div key={level} className="space-y-1 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--pv-text)]">{meta.label}</span>
                  <span className={delegatable ? 'text-[var(--pv-emerald)]' : 'text-[var(--pv-text-muted)]'}>
                    {delegatable ? 'Within your delegation ceiling' : 'Requires higher authority'}
                  </span>
                </div>
                <p className="text-[var(--pv-text-secondary)]">{meta.description}</p>
                <div className="font-mono-tabular text-[10px] text-[var(--pv-text-muted)]">
                  Default Rights: {meta.defaultPermissions.join(', ')}
                </div>
              </div>
            );
          })}
        </IosGroupedSection>
      )}

      <ModalDialog
        open={showUserModal}
        onClose={() => setShowUserModal(false)}
        title="Provision Delegated Officer"
        subtitle={`Delegation Ceiling enforced for ${actorRole}`}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveNewUser} className="space-y-4">
          <IosGroupedSection>
            <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Officer Name</label>
                <input
                  type="text"
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="PSI R. Kulkarni"
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Verified Buckle / ID</label>
                <input
                  type="text"
                  required
                  value={uBadge}
                  onChange={(e) => setUBadge(e.target.value)}
                  placeholder="MH-2044"
                  className="font-mono-tabular mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </div>

            <div className="px-4 py-2.5">
              <label className="block text-[11px] text-[var(--pv-text-muted)]">Assigned Role Level</label>
              <select
                value={uRole}
                onChange={(e) => handleRoleSelectionChange(e.target.value as RbacRoleLevel)}
                className="mt-0.5 min-h-[36px] w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              >
                {(Object.keys(RBAC_ROLE_META) as RbacRoleLevel[])
                  .filter((r) => canDelegateRole(actorRole, r))
                  .map((r) => (
                    <option key={r} value={r}>
                      {RBAC_ROLE_META[r].label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--pv-border)]">
              <div className="px-3 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Department</label>
                <input
                  type="text"
                  value={uDept}
                  onChange={(e) => setUDept(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-3 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Commissionerate</label>
                <input
                  type="text"
                  value={uComm}
                  onChange={(e) => setUComm(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-3 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Station</label>
                <input
                  type="text"
                  value={uStation}
                  onChange={(e) => setUStation(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </div>
          </IosGroupedSection>

          <div className="space-y-1.5">
            <div className="px-1 text-xs font-medium text-[var(--pv-text-muted)]">
              Granular Permissions (Sensitive modules require explicit grant)
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_RBAC_PERMISSIONS.map((perm) => {
                const active = uPerms.includes(perm);
                return (
                  <button
                    key={perm}
                    type="button"
                    onClick={() =>
                      setUPerms((prev) =>
                        prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
                      )
                    }
                    className={`rounded-[8px] px-2.5 py-1.5 text-[11px] font-semibold ${
                      active
                        ? 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]'
                        : 'bg-[var(--pv-fill)] text-[var(--pv-text-muted)]'
                    }`}
                  >
                    {perm}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--pv-text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" />
              Granted By: {activeRbacUser?.name ?? actorRole} · {formatUtcDisplay(Date.now())}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="min-h-[42px] rounded-[10px] bg-[var(--pv-fill)] px-4 text-xs font-semibold text-[var(--pv-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-[10px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
                Provision Account
              </button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
