import type { AuditEventEntity } from '../types';
import { newId } from '../timeAndId';
import { sha256Text } from './crypto';

export const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

export interface AuditChainVerification {
  totalEvents: number;
  isValid: boolean;
  brokenSeqNo: number | null;
  message: string;
}

export async function computeEntryHash(params: {
  auditId: string;
  seqNo: number;
  actor: string;
  action: string;
  objectRef: string;
  detail: string;
  timestamp: number;
  device: string;
  outcome: string;
  prevHash: string;
}): Promise<string> {
  const canonical = [
    params.auditId,
    String(params.seqNo),
    params.actor,
    params.action,
    params.objectRef,
    params.detail,
    String(params.timestamp),
    params.device,
    params.outcome,
    params.prevHash,
  ].join('|');
  return sha256Text(canonical);
}

export async function createNextAuditEvent(
  existingAsc: AuditEventEntity[],
  params: {
    actor: string;
    action: string;
    objectRef: string;
    detail: string;
    outcome?: AuditEventEntity['outcome'];
    timestamp?: number;
  },
): Promise<AuditEventEntity> {
  const latest = existingAsc.length > 0 ? existingAsc[existingAsc.length - 1] : null;
  const seqNo = (latest?.seqNo ?? 0) + 1;
  const prevHash = latest?.entryHash ?? GENESIS_HASH;
  const auditId = newId('aud');
  const timestamp = params.timestamp ?? Date.now();
  const outcome = params.outcome ?? 'SUCCESS';
  const device =
    typeof navigator !== 'undefined'
      ? `Web Vault (${navigator.platform || 'Browser'})`
      : 'Web Vault';
  const entryHash = await computeEntryHash({
    auditId,
    seqNo,
    actor: params.actor,
    action: params.action,
    objectRef: params.objectRef,
    detail: params.detail,
    timestamp,
    device,
    outcome,
    prevHash,
  });
  return {
    auditId,
    seqNo,
    actor: params.actor,
    action: params.action,
    objectRef: params.objectRef,
    detail: params.detail,
    timestamp,
    device,
    outcome,
    prevHash,
    entryHash,
  };
}

export async function verifyAuditChain(eventsAsc: AuditEventEntity[]): Promise<AuditChainVerification> {
  if (eventsAsc.length === 0) {
    return {
      totalEvents: 0,
      isValid: true,
      brokenSeqNo: null,
      message: 'Audit log is empty (genesis state).',
    };
  }
  let expectedPrev = GENESIS_HASH;
  let expectedSeq = 1;
  for (const e of eventsAsc) {
    if (e.seqNo !== expectedSeq || e.prevHash !== expectedPrev) {
      return {
        totalEvents: eventsAsc.length,
        isValid: false,
        brokenSeqNo: e.seqNo,
        message: `TAMPER DETECTED at audit seq #${e.seqNo}: chain link or sequence mismatch.`,
      };
    }
    const recomputed = await computeEntryHash({
      auditId: e.auditId,
      seqNo: e.seqNo,
      actor: e.actor,
      action: e.action,
      objectRef: e.objectRef,
      detail: e.detail,
      timestamp: e.timestamp,
      device: e.device,
      outcome: e.outcome,
      prevHash: e.prevHash,
    });
    if (recomputed !== e.entryHash) {
      return {
        totalEvents: eventsAsc.length,
        isValid: false,
        brokenSeqNo: e.seqNo,
        message: `TAMPER DETECTED at audit seq #${e.seqNo}: row hash mismatch.`,
      };
    }
    expectedPrev = e.entryHash;
    expectedSeq += 1;
  }
  return {
    totalEvents: eventsAsc.length,
    isValid: true,
    brokenSeqNo: null,
    message: `All ${eventsAsc.length} audit entries verified intact. Local hash-chain is tamper-evident, not server-proof.`,
  };
}
