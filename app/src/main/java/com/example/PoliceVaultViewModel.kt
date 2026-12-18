package com.example

import android.app.Application
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.common.VaultResult
import com.example.core.database.AuditEventEntity
import com.example.core.database.AudioNoteEntity
import com.example.core.database.CaseEntity
import com.example.core.database.DocumentEntity
import com.example.core.database.DocumentVersionEntity
import com.example.core.database.EvidenceCaptureEntity
import com.example.core.database.EvidenceItemEntity
import com.example.core.database.ForensicDatasetEntity
import com.example.core.database.ImportRecordEntity
import com.example.core.database.ImportedFileOutcome
import com.example.core.database.OcrResultEntity
import com.example.core.database.RegisterEntity
import com.example.core.database.RegisterRowEntity
import com.example.core.database.TemplateEntity
import com.example.core.database.WorkflowTaskEntity
import com.example.core.security.AuditChainVerification
import com.example.core.security.IntegrityCheckResult
import com.example.core.security.PinLockManager
import com.example.core.security.SecuritySettings
import com.example.core.storage.VaultStorageStats
import com.example.engine.forensics.CdrAnalysisResult
import com.example.engine.forensics.CdrNormalizedRow
import com.example.engine.forensics.CellSiteEvent
import com.example.engine.forensics.CorrelationTimelineItem
import com.example.engine.forensics.ForensicAnalyzers
import com.example.engine.forensics.ForensicParser
import com.example.engine.forensics.IpdrAnalysisResult
import com.example.engine.forensics.IpdrNormalizedRow
import com.example.engine.forensics.TowerReference
import com.example.engine.ocrpipeline.BitmapPreprocessor
import com.example.engine.ocrpipeline.OcrLanguageMode
import com.example.engine.ocrpipeline.OcrPageOutput
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File

data class ScanPageItem(
  val pageId: String = IdGenerator.newId("pg"),
  val originalBitmap: Bitmap,
  val displayBitmap: Bitmap,
  val ocrOutput: OcrPageOutput? = null,
  val rotationDeg: Float = 0f,
  val enhanced: Boolean = false,
)

data class ForensicWorkspaceState(
  val cdrRows: List<CdrNormalizedRow> = emptyList(),
  val ipdrRows: List<IpdrNormalizedRow> = emptyList(),
  val towerMap: Map<String, TowerReference> = emptyMap(),
  val cdrResult: CdrAnalysisResult? = null,
  val ipdrResult: IpdrAnalysisResult? = null,
  val cellEvents: List<CellSiteEvent> = emptyList(),
  val timeline: List<CorrelationTimelineItem> = emptyList(),
)

class PoliceVaultViewModel(application: Application) : AndroidViewModel(application) {
  private val app = application as PoliceVaultApp
  val container get() = app.container
  val repo get() = container.repository
  val pinLock get() = container.pinLockManager
  val ttsController get() = container.ttsController
  private val json = Json { ignoreUnknownKeys = true }

  val securitySettings: StateFlow<SecuritySettings> = pinLock.settingsFlow
    .stateIn(viewModelScope, SharingStarted.Eagerly, SecuritySettings())

  private val _isUnlocked = MutableStateFlow(false)
  val isUnlocked: StateFlow<Boolean> = _isUnlocked.asStateFlow()

  private val _lockError = MutableStateFlow<String?>(null)
  val lockError: StateFlow<String?> = _lockError.asStateFlow()

  private val _statusMessage = MutableStateFlow<String?>(null)
  val statusMessage: StateFlow<String?> = _statusMessage.asStateFlow()

  private val _pendingShareUris = MutableStateFlow<List<Pair<Uri, String>>>(emptyList())
  val pendingShareUris: StateFlow<List<Pair<Uri, String>>> = _pendingShareUris.asStateFlow()

  private val _lastImportOutcomes = MutableStateFlow<List<ImportedFileOutcome>>(emptyList())
  val lastImportOutcomes: StateFlow<List<ImportedFileOutcome>> = _lastImportOutcomes.asStateFlow()

  private val _searchQuery = MutableStateFlow("")
  val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

  private val _searchResults = MutableStateFlow<List<DocumentEntity>>(emptyList())
  val searchResults: StateFlow<List<DocumentEntity>> = _searchResults.asStateFlow()

  private val _scanPages = MutableStateFlow<List<ScanPageItem>>(emptyList())
  val scanPages: StateFlow<List<ScanPageItem>> = _scanPages.asStateFlow()

  private val _ocrBusy = MutableStateFlow(false)
  val ocrBusy: StateFlow<Boolean> = _ocrBusy.asStateFlow()

  private val _auditVerification = MutableStateFlow<AuditChainVerification?>(null)
  val auditVerification: StateFlow<AuditChainVerification?> = _auditVerification.asStateFlow()

  private val _storageStats = MutableStateFlow(VaultStorageStats(0, 0, 0, 0, 0))
  val storageStats: StateFlow<VaultStorageStats> = _storageStats.asStateFlow()

  private val _forensicState = MutableStateFlow(ForensicWorkspaceState())
  val forensicState: StateFlow<ForensicWorkspaceState> = _forensicState.asStateFlow()

  private var lastBackgroundTimestampMs: Long? = null

  val cases: StateFlow<List<CaseEntity>> = repo.casesFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val documents: StateFlow<List<DocumentEntity>> = repo.documentsFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val imports: StateFlow<List<ImportRecordEntity>> = repo.importsFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val evidenceItems: StateFlow<List<EvidenceItemEntity>> = repo.evidenceItemsFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val evidenceCaptures: StateFlow<List<EvidenceCaptureEntity>> = repo.evidenceCapturesFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val templates: StateFlow<List<TemplateEntity>> = repo.templatesFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val registers: StateFlow<List<RegisterEntity>> = repo.registersFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val tasks: StateFlow<List<WorkflowTaskEntity>> = repo.tasksFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val auditEvents: StateFlow<List<AuditEventEntity>> = repo.auditEventsFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val forensicDatasets: StateFlow<List<ForensicDatasetEntity>> = repo.forensicDatasetsFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
  val audioNotes: StateFlow<List<AudioNoteEntity>> = repo.audioNotesFlow
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  init {
    viewModelScope.launch {
      repo.seedDefaultsIfNeeded()
      repo.fileStore.purgeOldExports()
      refreshStorageStats()
    }
  }

  fun actorName(): String = securitySettings.value.officerDisplayName

  fun clearStatusMessage() {
    _statusMessage.value = null
  }

  fun postStatus(msg: String) {
    _statusMessage.value = msg
  }

  fun onAppBackgrounded() {
    lastBackgroundTimestampMs = System.currentTimeMillis()
  }

  fun onAppForegrounded() {
    val bgAt = lastBackgroundTimestampMs ?: return
    lastBackgroundTimestampMs = null
    val timeoutMs = securitySettings.value.autoLockTimeoutSeconds * 1000L
    if (System.currentTimeMillis() - bgAt >= timeoutMs) {
      _isUnlocked.value = false
    }
  }

  fun lockNow() {
    _isUnlocked.value = false
    _lockError.value = null
  }

  fun setupInitialPin(pin: String, enableBiometric: Boolean, officerName: String, station: String) {
    viewModelScope.launch {
      try {
        pinLock.configurePin(pin, enableBiometric, officerName, station)
        _isUnlocked.value = true
        _lockError.value = null
        container.auditLogger.log(
          officerName.ifBlank { "Duty Officer" },
          "LOGIN",
          "vault_lock",
          "Configured offline PIN lock (biometric=$enableBiometric)",
        )
      } catch (t: Throwable) {
        _lockError.value = t.message ?: "Invalid PIN"
      }
    }
  }

  fun attemptPinUnlock(pin: String) {
    viewModelScope.launch {
      when (val res = pinLock.verifyPin(pin)) {
        PinLockManager.PinVerifyOutcome.Success -> {
          _isUnlocked.value = true
          _lockError.value = null
          container.auditLogger.log(actorName(), "LOGIN", "vault_lock", "Unlocked vault with PIN")
        }
        is PinLockManager.PinVerifyOutcome.Failed -> {
          _lockError.value = if (res.lockoutMs > 0) {
            "Incorrect PIN (${res.attempts} attempts). Locked for ${res.lockoutMs / 1000}s."
          } else {
            "Incorrect PIN (attempt ${res.attempts})."
          }
          container.auditLogger.log(actorName(), "LOGIN", "vault_lock", "Failed PIN attempt #${res.attempts}", outcome = "DENIED")
        }
        is PinLockManager.PinVerifyOutcome.LockedOut -> {
          _lockError.value = "Too many failed attempts. Wait ${((res.remainingMs / 1000) + 1)}s."
        }
        PinLockManager.PinVerifyOutcome.NotConfigured -> {
          _lockError.value = "Set a vault PIN first."
        }
      }
    }
  }

  fun onBiometricSuccess() {
    viewModelScope.launch {
      pinLock.resetLockoutAfterBiometric()
      _isUnlocked.value = true
      _lockError.value = null
      container.auditLogger.log(actorName(), "LOGIN", "vault_lock", "Unlocked vault via BiometricPrompt")
    }
  }

  fun updateSearchQuery(query: String) {
    _searchQuery.value = query
    viewModelScope.launch {
      _searchResults.value = repo.searchDocuments(query)
    }
  }

  fun handleIncomingIntent(intent: Intent?) {
    if (intent == null) return
    val uris = mutableListOf<Pair<Uri, String>>()
    when (intent.action) {
      Intent.ACTION_VIEW -> {
        intent.data?.let { uris += it to "OpenWith" }
      }
      Intent.ACTION_SEND -> {
        @Suppress("DEPRECATION")
        val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        if (uri != null) uris += uri to "Share"
      }
      Intent.ACTION_SEND_MULTIPLE -> {
        @Suppress("DEPRECATION")
        val list = intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
        list?.forEach { uris += it to "ShareMultiple" }
      }
    }
    if (uris.isNotEmpty()) {
      _pendingShareUris.value = (_pendingShareUris.value + uris).distinctBy { it.first.toString() }
    }
  }

  fun enqueuePickedUris(uris: List<Uri>, source: String = "FilesPicker") {
    val pairs = uris.map { it to source }
    _pendingShareUris.value = (_pendingShareUris.value + pairs).distinctBy { it.first.toString() }
  }

  fun processPendingImports() {
    val queue = _pendingShareUris.value
    if (queue.isEmpty()) return
    viewModelScope.launch {
      val results = mutableListOf<ImportedFileOutcome>()
      for ((uri, src) in queue) {
        results += repo.importExternalUri(uri, src, actorName())
      }
      _lastImportOutcomes.value = results + _lastImportOutcomes.value
      _pendingShareUris.value = emptyList()
      refreshStorageStats()
      val accepted = results.count { it.importRecord.status == "ACCEPTED" }
      val dup = results.count { it.importRecord.status == "DUPLICATE" }
      val rej = results.count { it.importRecord.status == "REJECTED" }
      _statusMessage.value = "Import complete: $accepted accepted, $dup duplicate, $rej rejected."
    }
  }

  fun clearPendingImports() {
    _pendingShareUris.value = emptyList()
  }

  // --- Scanner & OCR Session (P2-S1 to P2-S4) ---
  fun addScanBitmap(bitmap: Bitmap) {
    _scanPages.value = _scanPages.value + ScanPageItem(originalBitmap = bitmap, displayBitmap = bitmap)
  }

  fun addScanUri(uri: Uri) {
    viewModelScope.launch(Dispatchers.IO) {
      val bmp = app.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
      if (bmp != null) {
        _scanPages.value = _scanPages.value + ScanPageItem(originalBitmap = bmp, displayBitmap = bmp)
      } else {
        _statusMessage.value = "Could not decode selected image."
      }
    }
  }

  fun addSampleSyntheticScanPage() {
    val bmp = Bitmap.createBitmap(900, 1200, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(bmp)
    canvas.drawColor(android.graphics.Color.WHITE)
    val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
      color = android.graphics.Color.BLACK
      textSize = 36f
    }
    canvas.drawText("SYNTHETIC TEST SCAN (RULE R12)", 60f, 120f, paint)
    canvas.drawText("Case Ref: SYN-CR-2026-041", 60f, 200f, paint)
    canvas.drawText("Station: Synthetic Training Unit", 60f, 260f, paint)
    canvas.drawText("Date: 2026-12-18", 60f, 320f, paint)
    canvas.drawText("Sample Note: Offline ML Kit OCR check.", 60f, 400f, paint)
    addScanBitmap(bmp)
  }

  fun rotateScanPage(pageId: String) {
    _scanPages.value = _scanPages.value.map { page ->
      if (page.pageId != pageId) page
      else {
        val nextRot = (page.rotationDeg + 90f) % 360f
        val rotated = BitmapPreprocessor.rotateBitmap(page.displayBitmap, 90f)
        page.copy(displayBitmap = rotated, rotationDeg = nextRot)
      }
    }
  }

  fun enhanceScanPage(pageId: String) {
    viewModelScope.launch(Dispatchers.Default) {
      _scanPages.value = _scanPages.value.map { page ->
        if (page.pageId != pageId) page
        else {
          val enhancedBmp = BitmapPreprocessor.enhanceDocumentContrast(page.displayBitmap)
          page.copy(displayBitmap = enhancedBmp, enhanced = true)
        }
      }
    }
  }

  fun moveScanPageUp(pageId: String) {
    val list = _scanPages.value.toMutableList()
    val idx = list.indexOfFirst { it.pageId == pageId }
    if (idx > 0) {
      val item = list.removeAt(idx)
      list.add(idx - 1, item)
      _scanPages.value = list
    }
  }

  fun removeScanPage(pageId: String) {
    _scanPages.value = _scanPages.value.filterNot { it.pageId == pageId }
  }

  fun runOfflineOcrOnSession(mode: OcrLanguageMode) {
    val pages = _scanPages.value
    if (pages.isEmpty()) return
    viewModelScope.launch {
      _ocrBusy.value = true
      try {
        val updated = pages.map { page ->
          val res = withContext(Dispatchers.Default) {
            container.ocrEngine.recognizeBitmap(page.displayBitmap, mode)
          }
          page.copy(ocrOutput = res)
        }
        _scanPages.value = updated
        _statusMessage.value = "Offline OCR completed across ${updated.size} page(s)."
      } catch (t: Throwable) {
        _statusMessage.value = "OCR error: ${t.message}"
      } finally {
        _ocrBusy.value = false
      }
    }
  }

  fun saveScanSessionToVault(
    title: String,
    languageLabel: String,
    caseId: String?,
    onSaved: (String) -> Unit,
  ) {
    val pages = _scanPages.value
    if (pages.isEmpty()) return
    viewModelScope.launch {
      val res = repo.saveScannedDocument(
        title = title,
        pageBitmaps = pages.map { it.originalBitmap },
        ocrTextsPerPage = pages.map { it.ocrOutput?.rawText.orEmpty() },
        ocrConfidences = pages.map { it.ocrOutput?.avgConfidence ?: -1f },
        ocrWordJsonPerPage = pages.map { it.ocrOutput?.wordConfidenceJson ?: "[]" },
        languageLabel = languageLabel,
        caseId = caseId,
        actor = actorName(),
      )
      when (res) {
        is VaultResult.Success -> {
          _scanPages.value = emptyList()
          refreshStorageStats()
          _statusMessage.value = "Saved immutable scan + OCR to vault."
          onSaved(res.data.docId)
        }
        is VaultResult.Error -> _statusMessage.value = "${res.message} ${res.actionableHint}"
      }
    }
  }

  fun observeVersions(docId: String): Flow<List<DocumentVersionEntity>> =
    repo.db.documentDao().observeVersions(docId)

  fun observeOcrPages(docId: String): Flow<List<OcrResultEntity>> =
    repo.db.ocrDao().observeForDoc(docId)

  fun observeRegisterRows(registerId: String): Flow<List<RegisterRowEntity>> =
    repo.db.registerDao().observeRows(registerId)

  fun shareExportedFile(file: File, mime: String) {
    val uri = FileProvider.getUriForFile(app, "${app.packageName}.fileprovider", file)
    val intent = Intent(Intent.ACTION_SEND).apply {
      type = mime
      putExtra(Intent.EXTRA_STREAM, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    val chooser = Intent.createChooser(intent, "Share / Open in External App").apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    app.startActivity(chooser)
  }

  fun verifyDocumentIntegrity(doc: DocumentEntity, onResult: (IntegrityCheckResult) -> Unit) {
    viewModelScope.launch {
      val res = repo.verifyObjectIntegrity(doc.docId, doc.originalPath, doc.originalSha256, actorName())
      onResult(res)
    }
  }

  fun refreshAuditAndStats() {
    viewModelScope.launch {
      _auditVerification.value = repo.verifyAuditChain()
      refreshStorageStats()
    }
  }

  fun refreshStorageStats() {
    _storageStats.value = repo.getStorageStats()
  }

  fun loadForensicDatasetIntoWorkspace(datasetId: String) {
    viewModelScope.launch(Dispatchers.IO) {
      val allDatasets = repo.forensicDatasetsFlow.stateIn(viewModelScope).value
      val cdrs = mutableListOf<CdrNormalizedRow>()
      val ipdrs = mutableListOf<IpdrNormalizedRow>()
      var towerMap = emptyMap<String, TowerReference>()

      for (ds in allDatasets) {
        val recs = repo.db.forensicDao().getRecords(ds.datasetId)
        when (ds.kind) {
          "CDR" -> if (ds.datasetId == datasetId || allDatasets.any { it.datasetId == datasetId }) {
            recs.forEach { r ->
              runCatching { json.decodeFromString<CdrNormalizedRow>(r.normalizedJson) }.getOrNull()?.let { cdrs += it }
            }
          }
          "IPDR" -> {
            recs.forEach { r ->
              runCatching { json.decodeFromString<IpdrNormalizedRow>(r.normalizedJson) }.getOrNull()?.let { ipdrs += it }
            }
          }
          "TOWER_REF" -> {
            val csvText = recs.firstOrNull()?.rawJson.orEmpty()
            if (csvText.isNotBlank()) towerMap = ForensicParser.parseTowerReferenceCsv(csvText)
          }
        }
      }

      val cdrRes = if (cdrs.isNotEmpty()) ForensicAnalyzers.analyzeCdr(cdrs) else null
      val ipdrRes = if (ipdrs.isNotEmpty()) ForensicAnalyzers.analyzeIpdr(ipdrs) else null
      val cellEv = ForensicAnalyzers.mapCellSites(cdrs, towerMap)
      val timeline = ForensicAnalyzers.buildCorrelationTimeline(cdrs, ipdrs, towerMap)

      _forensicState.value = ForensicWorkspaceState(
        cdrRows = cdrs,
        ipdrRows = ipdrs,
        towerMap = towerMap,
        cdrResult = cdrRes,
        ipdrResult = ipdrRes,
        cellEvents = cellEv,
        timeline = timeline,
      )
    }
  }

  fun createCustomTemplate(name: String, category: String, body: String) {
    viewModelScope.launch {
      repo.createCustomTemplate(name, category, body, actorName())
      _statusMessage.value = "Created custom template '$name'."
    }
  }

  fun loadSyntheticForensicFixtures() {
    viewModelScope.launch {
      repo.loadSyntheticForensicFixtures(actorName())
      _statusMessage.value = "Loaded Rule R12 synthetic CDR/IPDR/Tower fixtures."
    }
  }

  override fun onCleared() {
    super.onCleared()
    ttsController.shutdown()
  }
}
