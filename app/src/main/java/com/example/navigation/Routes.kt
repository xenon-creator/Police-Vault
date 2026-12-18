package com.example.navigation

import kotlinx.serialization.Serializable

@Serializable
data object HomeRoute

@Serializable
data object DocumentsRoute

@Serializable
data object ScanRoute

@Serializable
data object TemplatesRoute

@Serializable
data object MoreRoute

@Serializable
data class DocumentEditorRoute(val docId: String? = null)

@Serializable
data class TemplateFillRoute(val templateId: String)

@Serializable
data object IncomingShareRoute

@Serializable
data object EvidenceCameraRoute

@Serializable
data object CaseVaultRoute

@Serializable
data object RegistersRoute

@Serializable
data object ForensicSuiteRoute

@Serializable
data class GovernanceWorkspaceRoute(val initialTab: Int = 0)
