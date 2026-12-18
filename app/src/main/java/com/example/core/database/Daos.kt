package com.example.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface CaseDao {
  @Query("SELECT * FROM cases ORDER BY createdAt DESC")
  fun observeAll(): Flow<List<CaseEntity>>

  @Query("SELECT * FROM cases WHERE caseId = :id")
  suspend fun getById(id: String): CaseEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(item: CaseEntity)
}

@Dao
interface DocumentDao {
  @Query("SELECT * FROM documents ORDER BY updatedAt DESC")
  fun observeAll(): Flow<List<DocumentEntity>>

  @Query("SELECT * FROM documents WHERE caseId = :caseId ORDER BY updatedAt DESC")
  fun observeByCase(caseId: String): Flow<List<DocumentEntity>>

  @Query("SELECT * FROM documents WHERE docId = :docId")
  suspend fun getById(docId: String): DocumentEntity?

  @Query("SELECT * FROM documents WHERE originalSha256 = :sha256 LIMIT 1")
  suspend fun findByOriginalSha256(sha256: String): DocumentEntity?

  @Query(
    """
    SELECT d.* FROM documents d
    JOIN documents_fts fts ON d.rowid = fts.rowid
    WHERE documents_fts MATCH :ftsQuery
    ORDER BY d.updatedAt DESC
    """
  )
  suspend fun searchFts(ftsQuery: String): List<DocumentEntity>

  @Query(
    """
    SELECT * FROM documents
    WHERE title LIKE '%' || :query || '%'
       OR searchableText LIKE '%' || :query || '%'
       OR tags LIKE '%' || :query || '%'
    ORDER BY updatedAt DESC
    """
  )
  suspend fun searchLike(query: String): List<DocumentEntity>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(doc: DocumentEntity)

  @Query("SELECT * FROM document_versions WHERE docId = :docId ORDER BY createdAt DESC")
  fun observeVersions(docId: String): Flow<List<DocumentVersionEntity>>

  @Query("SELECT * FROM document_versions WHERE docId = :docId ORDER BY createdAt DESC")
  suspend fun getVersions(docId: String): List<DocumentVersionEntity>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insertVersion(version: DocumentVersionEntity)
}

@Dao
interface ImportRecordDao {
  @Query("SELECT * FROM import_records ORDER BY importedAt DESC")
  fun observeAll(): Flow<List<ImportRecordEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(record: ImportRecordEntity)
}

@Dao
interface EvidenceDao {
  @Query("SELECT * FROM evidence_items ORDER BY importedAt DESC")
  fun observeEvidenceItems(): Flow<List<EvidenceItemEntity>>

  @Query("SELECT * FROM evidence_items WHERE evidenceId = :id")
  suspend fun getEvidenceById(id: String): EvidenceItemEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertEvidenceItem(item: EvidenceItemEntity)

  @Query("SELECT * FROM evidence_captures ORDER BY capturedAt DESC")
  fun observeCaptures(): Flow<List<EvidenceCaptureEntity>>

  @Query("SELECT * FROM evidence_captures WHERE captureId = :id")
  suspend fun getCaptureById(id: String): EvidenceCaptureEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertCapture(capture: EvidenceCaptureEntity)
}

@Dao
interface OcrDao {
  @Query("SELECT * FROM ocr_results WHERE docId = :docId ORDER BY pageNo ASC")
  fun observeForDoc(docId: String): Flow<List<OcrResultEntity>>

  @Query("SELECT * FROM ocr_results WHERE docId = :docId ORDER BY pageNo ASC")
  suspend fun getForDoc(docId: String): List<OcrResultEntity>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(result: OcrResultEntity)
}

@Dao
interface TemplateDao {
  @Query("SELECT * FROM templates ORDER BY isBuiltIn DESC, name ASC")
  fun observeAll(): Flow<List<TemplateEntity>>

  @Query("SELECT * FROM templates WHERE templateId = :id")
  suspend fun getById(id: String): TemplateEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(template: TemplateEntity)
}

@Dao
interface RegisterDao {
  @Query("SELECT * FROM registers ORDER BY createdAt ASC")
  fun observeRegisters(): Flow<List<RegisterEntity>>

  @Query("SELECT * FROM register_rows WHERE registerId = :registerId ORDER BY serialNo DESC")
  fun observeRows(registerId: String): Flow<List<RegisterRowEntity>>

  @Query("SELECT COALESCE(MAX(serialNo), 0) FROM register_rows WHERE registerId = :registerId")
  suspend fun maxSerial(registerId: String): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertRegister(register: RegisterEntity)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertRow(row: RegisterRowEntity)
}

@Dao
interface WorkflowDao {
  @Query("SELECT * FROM workflow_tasks ORDER BY dueDate ASC")
  fun observeAll(): Flow<List<WorkflowTaskEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(task: WorkflowTaskEntity)

  @Query("DELETE FROM workflow_tasks WHERE taskId = :id")
  suspend fun deleteById(id: String)
}

@Dao
interface AuditDao {
  @Query("SELECT * FROM audit_events ORDER BY seqNo DESC")
  fun observeAllDesc(): Flow<List<AuditEventEntity>>

  @Query("SELECT * FROM audit_events ORDER BY seqNo ASC")
  suspend fun getAllOrderedAsc(): List<AuditEventEntity>

  @Query("SELECT * FROM audit_events ORDER BY seqNo DESC LIMIT 1")
  suspend fun getLatest(): AuditEventEntity?

  @Insert(onConflict = OnConflictStrategy.ABORT)
  suspend fun insert(event: AuditEventEntity)

  @Update
  suspend fun updateForTamperTestOnly(event: AuditEventEntity)
}

@Dao
interface ForensicDao {
  @Query("SELECT * FROM forensic_datasets ORDER BY importedAt DESC")
  fun observeDatasets(): Flow<List<ForensicDatasetEntity>>

  @Query("SELECT * FROM forensic_datasets WHERE datasetId = :id")
  suspend fun getDataset(id: String): ForensicDatasetEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsertDataset(dataset: ForensicDatasetEntity)

  @Query("SELECT * FROM forensic_records WHERE datasetId = :datasetId ORDER BY rowOrPage ASC")
  suspend fun getRecords(datasetId: String): List<ForensicRecordEntity>

  @Query("SELECT * FROM forensic_records WHERE datasetId = :datasetId ORDER BY rowOrPage ASC")
  fun observeRecords(datasetId: String): Flow<List<ForensicRecordEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insertRecords(records: List<ForensicRecordEntity>)
}

@Dao
interface AudioNoteDao {
  @Query("SELECT * FROM audio_notes ORDER BY createdAt DESC")
  fun observeAll(): Flow<List<AudioNoteEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(note: AudioNoteEntity)
}
