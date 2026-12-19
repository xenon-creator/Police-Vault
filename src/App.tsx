import React, { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Shield } from 'lucide-react';
import { VaultProvider, useVault } from './context/VaultContext';
import { AppShell } from './components/AppShell';
import { ToastBanner } from './components/VaultUi';
import { ExportCenter } from './components/ExportCenter';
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

const ROOT_TABS = ['home', 'documents', 'scan', 'templates', 'more'];

const VaultRouter: React.FC = () => {
  const { isUnlocked, route, statusMessage, clearStatus, goBack, isPrivacyCovered } = useVault();

  const navStateRef = useRef({ isUnlocked, routeName: route.name, goBack });
  navStateRef.current = { isUnlocked, routeName: route.name, goBack };

  // Android hardware / gesture Back button: close a dialog, go back one screen, or exit the app.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let removeListener: (() => void) | undefined;
    void import('@capacitor/app').then(async ({ App: NativeApp }) => {
      const handle = await NativeApp.addListener('backButton', () => {
        const state = navStateRef.current;
        if (!state.isUnlocked) {
          void NativeApp.exitApp();
          return;
        }
        if (document.querySelector('[role="dialog"]')) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          return;
        }
        if (ROOT_TABS.includes(state.routeName)) {
          void NativeApp.exitApp();
          return;
        }
        state.goBack();
      });
      if (disposed) {
        void handle.remove();
      } else {
        removeListener = () => void handle.remove();
      }
    });
    return () => {
      disposed = true;
      removeListener?.();
    };
  }, []);

  if (!isUnlocked) {
    return (
      <>
        {isPrivacyCovered && <PrivacyCover />}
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
      {isPrivacyCovered && <PrivacyCover />}
      <AppShell>{screen}</AppShell>
      <ExportCenter />
      <ToastBanner message={statusMessage} onDismiss={clearStatus} />
    </>
  );
};

const PrivacyCover: React.FC = () => (
  <div className="pv-privacy-cover" aria-hidden="true">
    <div className="flex flex-col items-center gap-2 text-center">
      <Shield className="h-8 w-8 text-[var(--pv-primary)]" />
      <span className="font-mono-tabular text-xs font-semibold tracking-widest text-[var(--pv-text-muted)]">
        POLICE VAULT · CONTENT PROTECTED
      </span>
    </div>
  </div>
);

export function App() {
  return (
    <VaultProvider>
      <VaultRouter />
    </VaultProvider>
  );
}

export default App;
