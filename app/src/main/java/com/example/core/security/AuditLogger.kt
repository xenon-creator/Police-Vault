package com.example.core.security

import android.os.Build
import com.example.core.common.IdGenerator
import com.example.core.database.AuditDao
import com.example.core.database.AuditEventEntity
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class AuditChainVerification(
  val totalEvents: Int,
  val isValid: Boolean,
  val brokenSeqNo: Long? = null,
  val message: String,
)

/**
 * Tamper-evident hash-chained local audit logger (P1-S5 & Rule R10).
 * Each row commits to prevHash = previous entryHash, making silent modification or deletion detectable.
 * Explicitly states this is tamper-evident locally (not tamper-proof without a remote audit server).
 */
class AuditLogger(private val auditDao: AuditDao) {
  private val mutex = Mutex()

  suspend fun log(
    actor: String,
    action: String,
    objectRef: String,
    detail: String,
    outcome: String = "SUCCESS",
    timestamp: Long = System.currentTimeMillis(),
  ): AuditEventEntity = mutex.withLock {
    val latest = auditDao.getLatest()
    val seqNo = (latest?.seqNo ?: 0L) + 1L
    val prevHash = latest?.entryHash ?: GENESIS_HASH
    val id = IdGenerator.newId("aud")
    val device = "${Build.MANUFACTURER} ${Build.MODEL} (API ${Build.VERSION.SDK_INT})"
    val entryHash = computeEntryHash(
      auditId = id,
      seqNo = seqNo,
      actor = actor,
      action = action,
      objectRef = objectRef,
      detail = detail,
      timestamp = timestamp,
      device = device,
      outcome = outcome,
      prevHash = prevHash,
    )
    val event = AuditEventEntity(
      auditId = id,
      seqNo = seqNo,
      actor = actor,
      action = action,
      objectRef = objectRef,
      detail = detail,
      timestamp = timestamp,
      device = device,
      outcome = outcome,
      prevHash = prevHash,
      entryHash = entryHash,
    )
    auditDao.insert(event)
    event
  }

  suspend fun verifyChain(): AuditChainVerification {
    val events = auditDao.getAllOrderedAsc()
    if (events.isEmpty()) {
      return AuditChainVerification(0, true, null, "Audit log is empty (genesis state).")
    }
    var expectedPrev = GENESIS_HASH
    var expectedSeq = 1L
    for (e in events) {
      if (e.seqNo != expectedSeq || e.prevHash != expectedPrev) {
        return AuditChainVerification(
          totalEvents = events.size,
          isValid = false,
          brokenSeqNo = e.seqNo,
          message = "TAMPER DETECTED at audit seq #${e.seqNo}: chain link or sequence mismatch.",
        )
      }
      val recomputed = computeEntryHash(
        auditId = e.auditId,
        seqNo = e.seqNo,
        actor = e.actor,
        action = e.action,
        objectRef = e.objectRef,
        detail = e.detail,
        timestamp = e.timestamp,
        device = e.device,
        outcome = e.outcome,
        prevHash = e.prevHash,
      )
      if (recomputed != e.entryHash) {
        return AuditChainVerification(
          totalEvents = events.size,
          isValid = false,
          brokenSeqNo = e.seqNo,
          message = "TAMPER DETECTED at audit seq #${e.seqNo}: row hash mismatch.",
        )
      }
      expectedPrev = e.entryHash
      expectedSeq++
    }
    return AuditChainVerification(
      totalEvents = events.size,
      isValid = true,
      brokenSeqNo = null,
      message = "All ${events.size} audit entries verified intact. Local hash-chain is tamper-evident, not server-proof.",
    )
  }

  companion object {
    const val GENESIS_HASH = "0000000000000000000000000000000000000000000000000000000000000000"

    fun computeEntryHash(
      auditId: String,
      seqNo: Long,
      actor: String,
      action: String,
      objectRef: String,
      detail: String,
      timestamp: Long,
      device: String,
      outcome: String,
      prevHash: String,
    ): String {
      val canonical = listOf(
        auditId,
        seqNo.toString(),
        actor,
        action,
        objectRef,
        detail,
        timestamp.toString(),
        device,
        outcome,
        prevHash,
      ).joinToString("|")
      return HashUtil.sha256(canonical.toByteArray(Charsets.UTF_8))
    }
  }
}
