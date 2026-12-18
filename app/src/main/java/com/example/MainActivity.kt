package com.example

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DocumentScanner
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.Style
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.example.core.designsystem.PoliceVaultTheme
import com.example.feature.cases.CaseVaultScreen
import com.example.feature.documents.DocumentEditorScreen
import com.example.feature.documents.DocumentsListScreen
import com.example.feature.evidencecamera.EvidenceCameraScreen
import com.example.feature.forensics.ForensicSuiteScreen
import com.example.feature.home.HomeScreen
import com.example.feature.incomingshare.IncomingShareScreen
import com.example.feature.lock.VaultLockGateScreen
import com.example.feature.more.GovernanceWorkspaceScreen
import com.example.feature.more.MoreHubScreen
import com.example.feature.registers.RegistersScreen
import com.example.feature.scanner.ScannerScreen
import com.example.feature.templates.TemplateFillScreen
import com.example.feature.templates.TemplatesStudioScreen
import com.example.navigation.CaseVaultRoute
import com.example.navigation.DocumentEditorRoute
import com.example.navigation.DocumentsRoute
import com.example.navigation.EvidenceCameraRoute
import com.example.navigation.ForensicSuiteRoute
import com.example.navigation.GovernanceWorkspaceRoute
import com.example.navigation.HomeRoute
import com.example.navigation.IncomingShareRoute
import com.example.navigation.MoreRoute
import com.example.navigation.RegistersRoute
import com.example.navigation.ScanRoute
import com.example.navigation.TemplateFillRoute
import com.example.navigation.TemplatesRoute

class MainActivity : FragmentActivity() {
  private val viewModel: PoliceVaultViewModel by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Rule P1-S1: Block screenshots and blank recents thumbnail on sensitive vault screens
    window.setFlags(
      WindowManager.LayoutParams.FLAG_SECURE,
      WindowManager.LayoutParams.FLAG_SECURE,
    )
    enableEdgeToEdge()
    viewModel.handleIncomingIntent(intent)

    setContent {
      val settings by viewModel.securitySettings.collectAsStateWithLifecycle()
      val isUnlocked by viewModel.isUnlocked.collectAsStateWithLifecycle()
      val lockError by viewModel.lockError.collectAsStateWithLifecycle()
      val lifecycleOwner = LocalLifecycleOwner.current

      DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
          when (event) {
            Lifecycle.Event.ON_STOP -> viewModel.onAppBackgrounded()
            Lifecycle.Event.ON_START -> viewModel.onAppForegrounded()
            else -> Unit
          }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
      }

      PoliceVaultTheme(highContrast = settings.highContrastMode) {
        if (!isUnlocked) {
          VaultLockGateScreen(
            settings = settings,
            lockError = lockError,
            onSetupPin = { pin, bio, name, st -> viewModel.setupInitialPin(pin, bio, name, st) },
            onAttemptUnlock = { pin -> viewModel.attemptPinUnlock(pin) },
            onBiometricSuccess = { viewModel.onBiometricSuccess() },
          )
        } else {
          PoliceVaultMainShell(viewModel = viewModel)
        }
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    viewModel.handleIncomingIntent(intent)
  }
}

private data class TopLevelTab(
  val label: String,
  val icon: ImageVector,
  val route: Any,
  val testTag: String,
)

@Composable
private fun PoliceVaultMainShell(viewModel: PoliceVaultViewModel) {
  val navController = rememberNavController()
  val snackbarHostState = remember { SnackbarHostState() }

  val settings by viewModel.securitySettings.collectAsStateWithLifecycle()
  val cases by viewModel.cases.collectAsStateWithLifecycle()
  val documents by viewModel.documents.collectAsStateWithLifecycle()
  val imports by viewModel.imports.collectAsStateWithLifecycle()
  val evidenceItems by viewModel.evidenceItems.collectAsStateWithLifecycle()
  val evidenceCaptures by viewModel.evidenceCaptures.collectAsStateWithLifecycle()
  val templates by viewModel.templates.collectAsStateWithLifecycle()
  val registers by viewModel.registers.collectAsStateWithLifecycle()
  val tasks by viewModel.tasks.collectAsStateWithLifecycle()
  val auditEvents by viewModel.auditEvents.collectAsStateWithLifecycle()
  val forensicDatasets by viewModel.forensicDatasets.collectAsStateWithLifecycle()
  val audioNotes by viewModel.audioNotes.collectAsStateWithLifecycle()

  val pendingShares by viewModel.pendingShareUris.collectAsStateWithLifecycle()
  val lastImportOutcomes by viewModel.lastImportOutcomes.collectAsStateWithLifecycle()
  val searchQuery by viewModel.searchQuery.collectAsStateWithLifecycle()
  val searchResults by viewModel.searchResults.collectAsStateWithLifecycle()
  val scanPages by viewModel.scanPages.collectAsStateWithLifecycle()
  val ocrBusy by viewModel.ocrBusy.collectAsStateWithLifecycle()
  val auditVerification by viewModel.auditVerification.collectAsStateWithLifecycle()
  val storageStats by viewModel.storageStats.collectAsStateWithLifecycle()
  val forensicState by viewModel.forensicState.collectAsStateWithLifecycle()
  val statusMessage by viewModel.statusMessage.collectAsStateWithLifecycle()

  LaunchedEffect(statusMessage) {
    val msg = statusMessage ?: return@LaunchedEffect
    snackbarHostState.showSnackbar(msg)
    viewModel.clearStatusMessage()
  }

  LaunchedEffect(pendingShares) {
    if (pendingShares.isNotEmpty()) {
      navController.navigate(IncomingShareRoute) {
        launchSingleTop = true
      }
    }
  }

  val topTabs = remember {
    listOf(
      TopLevelTab("Home", Icons.Outlined.Home, HomeRoute, "tab_home"),
      TopLevelTab("Documents", Icons.Outlined.Description, DocumentsRoute, "tab_documents"),
      TopLevelTab("Scan", Icons.Outlined.DocumentScanner, ScanRoute, "tab_scan"),
      TopLevelTab("Templates", Icons.Outlined.Style, TemplatesRoute, "tab_templates"),
      TopLevelTab("More", Icons.Outlined.Menu, MoreRoute, "tab_more"),
    )
  }

  val navBackStackEntry by navController.currentBackStackEntryAsState()
  val currentDest = navBackStackEntry?.destination
  val showTopLevelNav = currentDest == null ||
    currentDest.hasRoute<HomeRoute>() ||
    currentDest.hasRoute<DocumentsRoute>() ||
    currentDest.hasRoute<ScanRoute>() ||
    currentDest.hasRoute<TemplatesRoute>() ||
    currentDest.hasRoute<MoreRoute>()

  BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
    val useRail = maxWidth >= 600.dp

    Scaffold(
      snackbarHost = { SnackbarHost(snackbarHostState) },
      bottomBar = {
        if (showTopLevelNav && !useRail) {
          NavigationBar {
            topTabs.forEach { tab ->
              val selected = when (tab.route) {
                is HomeRoute -> currentDest?.hasRoute<HomeRoute>() == true
                is DocumentsRoute -> currentDest?.hasRoute<DocumentsRoute>() == true
                is ScanRoute -> currentDest?.hasRoute<ScanRoute>() == true
                is TemplatesRoute -> currentDest?.hasRoute<TemplatesRoute>() == true
                is MoreRoute -> currentDest?.hasRoute<MoreRoute>() == true
                else -> false
              }
              NavigationBarItem(
                selected = selected,
                onClick = {
                  navController.navigate(tab.route) {
                    popUpTo<HomeRoute> { saveState = true }
                    launchSingleTop = true
                    restoreState = true
                  }
                },
                icon = { Icon(tab.icon, contentDescription = tab.label) },
                label = { Text(tab.label) },
                modifier = Modifier.testTag(tab.testTag),
              )
            }
          }
        }
      },
    ) { innerPadding ->
      Row(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
        if (showTopLevelNav && useRail) {
          NavigationRail {
            topTabs.forEach { tab ->
              val selected = when (tab.route) {
                is HomeRoute -> currentDest?.hasRoute<HomeRoute>() == true
                is DocumentsRoute -> currentDest?.hasRoute<DocumentsRoute>() == true
                is ScanRoute -> currentDest?.hasRoute<ScanRoute>() == true
                is TemplatesRoute -> currentDest?.hasRoute<TemplatesRoute>() == true
                is MoreRoute -> currentDest?.hasRoute<MoreRoute>() == true
                else -> false
              }
              NavigationRailItem(
                selected = selected,
                onClick = {
                  navController.navigate(tab.route) {
                    popUpTo<HomeRoute> { saveState = true }
                    launchSingleTop = true
                    restoreState = true
                  }
                },
                icon = { Icon(tab.icon, contentDescription = tab.label) },
                label = { Text(tab.label) },
                modifier = Modifier.testTag(tab.testTag),
              )
            }
          }
        }

        NavHost(
          navController = navController,
          startDestination = HomeRoute,
          modifier = Modifier.weight(1f),
        ) {
          composable<HomeRoute> {
            HomeScreen(
              settings = settings,
              documents = documents,
              cases = cases,
              pendingShareCount = pendingShares.size,
              searchQuery = searchQuery,
              searchResults = searchResults,
              onSearchQueryChange = viewModel::updateSearchQuery,
              onLockNow = viewModel::lockNow,
              onOpenScan = { navController.navigate(ScanRoute) },
              onOpenTemplates = { navController.navigate(TemplatesRoute) },
              onOpenEvidenceCamera = { navController.navigate(EvidenceCameraRoute) },
              onOpenIncomingShare = { navController.navigate(IncomingShareRoute) },
              onOpenForensics = { navController.navigate(ForensicSuiteRoute) },
              onOpenCaseVault = { navController.navigate(CaseVaultRoute) },
              onOpenDocument = { docId -> navController.navigate(DocumentEditorRoute(docId)) },
            )
          }

          composable<DocumentsRoute> {
            DocumentsListScreen(
              documents = documents,
              onCreateNew = { navController.navigate(DocumentEditorRoute(null)) },
              onOpenDocument = { docId -> navController.navigate(DocumentEditorRoute(docId)) },
            )
          }

          composable<ScanRoute> {
            ScannerScreen(
              pages = scanPages,
              ocrBusy = ocrBusy,
              onAddBitmap = viewModel::addScanBitmap,
              onAddUri = viewModel::addScanUri,
              onAddSamplePage = viewModel::addSampleSyntheticScanPage,
              onRotatePage = viewModel::rotateScanPage,
              onEnhancePage = viewModel::enhanceScanPage,
              onMovePageUp = viewModel::moveScanPageUp,
              onRemovePage = viewModel::removeScanPage,
              onRunOcr = viewModel::runOfflineOcrOnSession,
              onSaveSession = { title, lang ->
                viewModel.saveScanSessionToVault(title, lang, null) { savedDocId ->
                  navController.navigate(DocumentEditorRoute(savedDocId))
                }
              },
            )
          }

          composable<TemplatesRoute> {
            TemplatesStudioScreen(
              templates = templates,
              onOpenTemplate = { tplId -> navController.navigate(TemplateFillRoute(tplId)) },
              onCreateCustomTemplate = { name, cat, body ->
                viewModel.createCustomTemplate(name, cat, body)
              },
            )
          }

          composable<MoreRoute> {
            MoreHubScreen(
              onOpenRegisters = { navController.navigate(RegistersRoute) },
              onOpenCaseVault = { navController.navigate(CaseVaultRoute) },
              onOpenIncomingShare = { navController.navigate(IncomingShareRoute) },
              onOpenEvidenceCamera = { navController.navigate(EvidenceCameraRoute) },
              onOpenForensics = { navController.navigate(ForensicSuiteRoute) },
              onOpenGovernance = { tab -> navController.navigate(GovernanceWorkspaceRoute(tab)) },
            )
          }

          composable<DocumentEditorRoute> { backStackEntry ->
            val route = backStackEntry.toRoute<DocumentEditorRoute>()
            val versions by remember(route.docId) {
              route.docId?.let { viewModel.observeVersions(it) }
                ?: kotlinx.coroutines.flow.flowOf(emptyList())
            }.collectAsStateWithLifecycle(emptyList())
            val ocrPages by remember(route.docId) {
              route.docId?.let { viewModel.observeOcrPages(it) }
                ?: kotlinx.coroutines.flow.flowOf(emptyList())
            }.collectAsStateWithLifecycle(emptyList())

            DocumentEditorScreen(
              docId = route.docId,
              repository = viewModel.repo,
              actorName = viewModel.actorName(),
              versions = versions,
              ocrPages = ocrPages,
              onBack = { navController.popBackStack() },
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
            )
          }

          composable<TemplateFillRoute> { backStackEntry ->
            val route = backStackEntry.toRoute<TemplateFillRoute>()
            val tpl = templates.find { it.templateId == route.templateId }
            TemplateFillScreen(
              template = tpl,
              defaultOfficer = settings.officerDisplayName,
              defaultStation = settings.officerStation,
              repository = viewModel.repo,
              onBack = { navController.popBackStack() },
              onSavedDocument = { docId -> navController.navigate(DocumentEditorRoute(docId)) },
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
            )
          }

          composable<IncomingShareRoute> {
            IncomingShareScreen(
              pendingUris = pendingShares,
              lastOutcomes = lastImportOutcomes,
              importHistory = imports,
              onEnqueueUris = { uris -> viewModel.enqueuePickedUris(uris) },
              onProcessQueue = viewModel::processPendingImports,
              onClearQueue = viewModel::clearPendingImports,
              onOpenDocument = { docId -> navController.navigate(DocumentEditorRoute(docId)) },
              onBack = { navController.popBackStack() },
            )
          }

          composable<EvidenceCameraRoute> {
            EvidenceCameraScreen(
              captures = evidenceCaptures,
              repository = viewModel.repo,
              actorName = viewModel.actorName(),
              onBack = { navController.popBackStack() },
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
            )
          }

          composable<CaseVaultRoute> {
            CaseVaultScreen(
              cases = cases,
              documents = documents,
              evidenceItems = evidenceItems,
              repository = viewModel.repo,
              actorName = viewModel.actorName(),
              defaultStation = settings.officerStation,
              onBack = { navController.popBackStack() },
              onStatusMessage = viewModel::postStatus,
            )
          }

          composable<RegistersRoute> {
            RegistersScreen(
              registers = registers,
              repository = viewModel.repo,
              actorName = viewModel.actorName(),
              onBack = { navController.popBackStack() },
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
            )
          }

          composable<ForensicSuiteRoute> {
            ForensicSuiteScreen(
              datasets = forensicDatasets,
              state = forensicState,
              repository = viewModel.repo,
              actorName = viewModel.actorName(),
              onLoadSyntheticFixtures = {
                viewModel.loadSyntheticForensicFixtures()
              },
              onAnalyzeDataset = viewModel::loadForensicDatasetIntoWorkspace,
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
              onBack = { navController.popBackStack() },
            )
          }

          composable<GovernanceWorkspaceRoute> { backStackEntry ->
            val route = backStackEntry.toRoute<GovernanceWorkspaceRoute>()
            LaunchedEffect(Unit) {
              viewModel.refreshAuditAndStats()
            }
            GovernanceWorkspaceScreen(
              initialTab = route.initialTab,
              tasks = tasks,
              audioNotes = audioNotes,
              auditEvents = auditEvents,
              auditVerification = auditVerification,
              storageStats = storageStats,
              settings = settings,
              pinLockManager = viewModel.pinLock,
              ttsController = viewModel.ttsController,
              repository = viewModel.repo,
              onVerifyAudit = viewModel::refreshAuditAndStats,
              onShareFile = viewModel::shareExportedFile,
              onStatusMessage = viewModel::postStatus,
              onBack = { navController.popBackStack() },
            )
          }
        }
      }
    }
  }
}
