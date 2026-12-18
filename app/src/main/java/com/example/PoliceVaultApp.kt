package com.example

import android.app.Application
import com.example.core.database.PoliceVaultDatabase
import com.example.core.database.VaultRepository
import com.example.core.security.AuditLogger
import com.example.core.security.CryptoManager
import com.example.core.security.IntegrityVerifier
import com.example.core.security.PinLockManager
import com.example.core.storage.VaultFileStore
import com.example.engine.ocrpipeline.OcrEngine
import com.example.engine.speech.OfflineTtsController

class AppContainer(application: Application) {
  val db: PoliceVaultDatabase by lazy { PoliceVaultDatabase.getInstance(application) }
  val cryptoManager: CryptoManager by lazy { CryptoManager(application) }
  val fileStore: VaultFileStore by lazy { VaultFileStore(application, cryptoManager) }
  val pinLockManager: PinLockManager by lazy { PinLockManager(application) }
  val auditLogger: AuditLogger by lazy { AuditLogger(db.auditDao()) }
  val integrityVerifier: IntegrityVerifier by lazy { IntegrityVerifier(cryptoManager) }
  val ocrEngine: OcrEngine by lazy { OcrEngine() }
  val ttsController: OfflineTtsController by lazy { OfflineTtsController(application) }
  val repository: VaultRepository by lazy {
    VaultRepository(
      context = application,
      db = db,
      cryptoManager = cryptoManager,
      fileStore = fileStore,
      auditLogger = auditLogger,
      integrityVerifier = integrityVerifier,
    )
  }
}

class PoliceVaultApp : Application() {
  lateinit var container: AppContainer
    private set

  override fun onCreate() {
    super.onCreate()
    container = AppContainer(this)
  }
}
