package com.example.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
  entities = [
    CaseEntity::class,
    DocumentEntity::class,
    DocumentFtsEntity::class,
    DocumentVersionEntity::class,
    ImportRecordEntity::class,
    EvidenceItemEntity::class,
    EvidenceCaptureEntity::class,
    OcrResultEntity::class,
    TemplateEntity::class,
    RegisterEntity::class,
    RegisterRowEntity::class,
    WorkflowTaskEntity::class,
    AuditEventEntity::class,
    ForensicDatasetEntity::class,
    ForensicRecordEntity::class,
    AudioNoteEntity::class,
  ],
  version = 1,
  exportSchema = true,
)
abstract class PoliceVaultDatabase : RoomDatabase() {
  abstract fun caseDao(): CaseDao
  abstract fun documentDao(): DocumentDao
  abstract fun importRecordDao(): ImportRecordDao
  abstract fun evidenceDao(): EvidenceDao
  abstract fun ocrDao(): OcrDao
  abstract fun templateDao(): TemplateDao
  abstract fun registerDao(): RegisterDao
  abstract fun workflowDao(): WorkflowDao
  abstract fun auditDao(): AuditDao
  abstract fun forensicDao(): ForensicDao
  abstract fun audioNoteDao(): AudioNoteDao

  companion object {
    @Volatile
    private var INSTANCE: PoliceVaultDatabase? = null

    fun getInstance(context: Context): PoliceVaultDatabase {
      return INSTANCE ?: synchronized(this) {
        INSTANCE ?: Room.databaseBuilder(
          context.applicationContext,
          PoliceVaultDatabase::class.java,
          "police_vault_db",
        ).build().also { INSTANCE = it }
      }
    }
  }
}
