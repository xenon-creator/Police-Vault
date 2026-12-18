import React from 'react';
import { VaultProvider, useVault } from './context/VaultContext';
import { AppShell } from './components/AppShell';
import { ToastBanner } from './components/VaultUi';
import { LockScreen } from './screens/LockScreen';
import { HomeScreen } from './screens/HomeScreen';
import { DocumentEditorScreen, DocumentsScreen } from './screens/DocumentsScreen';
import { ScannerScreen } from './screens/ScannerScreen';
import { TemplateFillScreen, TemplatesScreen } from './screens/TemplatesScreen';
import { CaseVaultScreen } from './screens/CaseVaultScreen';
import { EvidenceCameraScreen } from './screens/EvidenceCameraScreen';
import { IncomingShareScreen } from './screens/IncomingShareScreen';
import { RegistersScreen } from './screens/RegistersScreen';
import { ForensicSuiteScreen } from './screens/ForensicSuiteScreen';
import { GovernanceWorkspaceScreen, MoreHubScreen } from './screens/MoreAndGovernanceScreen';
import { PdfUtilitiesScreen } from './screens/PdfUtilitiesScreen';
import { RbacAdminScreen } from './screens/RbacAdminScreen';
import { OsintWorkspaceScreen } from './screens/OsintWorkspaceScreen';

const VaultRouter: React.FC = () => {
  const { isUnlocked, route, statusMessage, clearStatus } = useVault();

  if (!isUnlocked) {
    return (
      <>
        <LockScreen />
        <ToastBanner message={statusMessage} onDismiss={clearStatus} />
      </>
    );
  }

  let screen: React.ReactNode;
  switch (route.name) {
    case 'home':
      screen = <HomeScreen />;
      break;
    case 'documents':
      screen = <DocumentsScreen />;
      break;
    case 'document_editor':
      screen = <DocumentEditorScreen docId={route.docId} />;
      break;
    case 'scan':
      screen = <ScannerScreen />;
      break;
    case 'templates':
      screen = <TemplatesScreen />;
      break;
    case 'template_fill':
      screen = <TemplateFillScreen templateId={route.templateId} />;
      break;
    case 'more':
      screen = <MoreHubScreen />;
      break;
    case 'case_vault':
      screen = <CaseVaultScreen />;
      break;
    case 'evidence_camera':
      screen = <EvidenceCameraScreen />;
      break;
    case 'incoming_share':
      screen = <IncomingShareScreen />;
      break;
    case 'registers':
      screen = <RegistersScreen />;
      break;
    case 'forensic_suite':
      screen = <ForensicSuiteScreen />;
      break;
    case 'governance':
      screen = <GovernanceWorkspaceScreen initialTab={route.initialTab} />;
      break;
    case 'pdf_utilities':
      screen = <PdfUtilitiesScreen />;
      break;
    case 'rbac_admin':
      screen = <RbacAdminScreen />;
      break;
    case 'osint_workspace':
      screen = <OsintWorkspaceScreen />;
      break;
  }

  return (
    <>
      <AppShell>{screen}</AppShell>
      <ToastBanner message={statusMessage} onDismiss={clearStatus} />
    </>
  );
};

export function App() {
  return (
    <VaultProvider>
      <VaultRouter />
    </VaultProvider>
  );
}

export default App;
