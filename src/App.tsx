import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MobileAccessGate } from './components/MobileAccessGate';
import { MobilePdaWorkspace } from './components/MobilePdaWorkspace';
import {
  ensureCloudCatalogHydrated,
  fetchBootstrap,
  fetchPdaConfig,
  fetchPdaOpsRates,
  fetchPdaRecords,
  fetchTariffs,
  getLastCloudCatalogVersion,
  isStaticHostingMode,
} from './lib/api';
import {
  loginWithUsernamePassword,
  logoutCustomSession,
  setCurrentCustomUserState,
  subscribeCustomAuthState,
  type CustomUserAccount,
} from './lib/customAuth';
import {
  normalizeAccessEmail,
  PRIMARY_ADMIN_EMAIL,
  resolveRequestedViewFromSearch,
  resolveUserCloudRole,
  testFirestoreConnection,
} from './lib/firebaseAccess';
import { subscribeCloudCatalogVersion } from './lib/firebaseCatalog';
import {
  subscribeCloudPdaConfig,
  subscribeCloudPdaRecords,
} from './lib/firebasePda';
import {
  signInWithGoogleAccount,
  signOutGoogleWorkspace,
  subscribeGoogleAuthState,
} from './lib/googleAuth';
import type { PdaOpsRateRecord, PdaSavedRecord, PdaWorkspaceConfig } from './lib/pdaTypes';
import type {
  AccessRole,
  ClsClientRecord,
  PortRecord,
  PortalSettings,
  TariffRecord,
  TerminalRecord,
} from './lib/types';

const DEFAULT_SETTINGS: PortalSettings = {
  brandName: 'ISS PDA Móvil',
  eyebrowText: 'ISS Marine Services Mexico',
  heroTitle: 'ISS PDA Móvil',
  heroHighlight: 'Proforma Disbursement Account',
  heroSubtitle: 'Calculadora móvil de Proforma Disbursement Account conectada a Google Sheets.',
  heroImageUrl: '/assets/hero_maritime_terminal.jpg',
  logoImageUrl: '/assets/inchcape_logo.png',
  logoOpacity: 0.9,
  defaultRoe: 19.5,
  footerText: 'ISS Marine Services Mexico · Proforma Disbursement Account',
  sheetsBridgeUrl: '',
  sheetsSpreadsheetUrl: '',
  lastSyncAt: null,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [ports, setPorts] = useState<PortRecord[]>([]);
  const [terminals, setTerminals] = useState<TerminalRecord[]>([]);
  const [clsClients, setClsClients] = useState<ClsClientRecord[]>([]);
  const [settings, setSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [tariffs, setTariffs] = useState<TariffRecord[]>([]);

  const [pdaConfig, setPdaConfig] = useState<PdaWorkspaceConfig | null>(null);
  const [pdaRecords, setPdaRecords] = useState<PdaSavedRecord[]>([]);
  const [pdaOpsRates, setPdaOpsRates] = useState<PdaOpsRateRecord[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // URL invite hints (?view=..., ?invite=..., ?user=...)
  const initialLinkState = useMemo(
    () =>
      typeof window !== 'undefined'
        ? resolveRequestedViewFromSearch(window.location.search)
        : { requestedView: null, inviteEmail: null, inviteUsername: null },
    []
  );
  const [requestedView, setRequestedView] = useState<AccessRole | null>(
    initialLinkState.requestedView
  );
  const inviteEmail = initialLinkState.inviteEmail;
  const inviteUsername = initialLinkState.inviteUsername;

  // Dual Authentication state: (1) Admin-provisioned Username/Password OR (2) Firebase Google Auth
  const [customUser, setCustomUser] = useState<CustomUserAccount | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [googleAuthorizedRole, setGoogleAuthorizedRole] = useState<AccessRole>('public');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      setLoadError(null);
      const [boot, allTariffs, remotePdaCfg, remotePdaRecs, remoteOpsRates] = await Promise.all([
        fetchBootstrap(),
        fetchTariffs(true),
        fetchPdaConfig().catch(() => null),
        fetchPdaRecords().catch(() => [] as PdaSavedRecord[]),
        fetchPdaOpsRates().catch(() => [] as PdaOpsRateRecord[]),
      ]);
      setPorts(boot.ports);
      setTerminals(boot.terminals);
      setClsClients(boot.clsClients);
      setSettings(boot.settings);
      setTariffs(allTariffs);
      if (remotePdaCfg) setPdaConfig(remotePdaCfg);
      setPdaRecords(remotePdaRecs);
      setPdaOpsRates(remoteOpsRates);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error al cargar los datos de la PDA.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData();
    void testFirestoreConnection();
  }, [loadAllData]);

  // Subscribe to in-memory Custom Username/Password session
  useEffect(() => {
    return subscribeCustomAuthState((user) => {
      setCustomUser(user);
    });
  }, []);

  // Subscribe to Firebase Auth (both Google & Admin-provisioned Username/Password) and resolve cloud RBAC role
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeGoogleAuthState((user) => {
      if (!active) return;
      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setGoogleAuthorizedRole('public');
        setCurrentCustomUserState(null);
        setCheckingAccess(false);
        return;
      }

      const isPrimaryAdmin =
        Boolean(user.emailVerified) &&
        normalizeAccessEmail(user.email || '') === PRIMARY_ADMIN_EMAIL;

      if (isPrimaryAdmin) {
        setGoogleAuthorizedRole('admin');
        setCurrentCustomUserState(null);
        setCheckingAccess(false);
        return;
      }

      setCheckingAccess(true);
      resolveUserCloudRole(user)
        .then((resolved) => {
          if (!active) return;
          setGoogleAuthorizedRole(resolved.role);
          setCurrentCustomUserState(
            resolved.authorized && resolved.customAccount ? resolved.customAccount : null
          );
        })
        .catch((err) => {
          if (!active) return;
          console.error('Error resolving cloud role:', err);
          setGoogleAuthorizedRole('public');
          setCurrentCustomUserState(null);
        })
        .finally(() => {
          if (active) setCheckingAccess(false);
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Effective session role resolution
  const authorizedRole: AccessRole = customUser ? customUser.role : googleAuthorizedRole;
  const role: AccessRole = useMemo(() => {
    if (customUser) {
      if (customUser.role === 'admin') {
        return requestedView === 'user' ? 'user' : 'admin';
      }
      return 'user';
    }
    if (googleAuthorizedRole === 'admin') {
      return requestedView === 'user' ? 'user' : 'admin';
    }
    if (googleAuthorizedRole === 'user') {
      return requestedView === 'admin' ? 'public' : 'user';
    }
    return 'public';
  }, [customUser, googleAuthorizedRole, requestedView]);

  const isAuthorizedSession = Boolean(customUser) ||
    (authReady && !checkingAccess && Boolean(authUser) && (role === 'admin' || role === 'user'));

  const sessionActorKey = customUser
    ? `custom:${customUser.id}:${role}`
    : authUser
      ? `fb:${authUser.uid}:${role}`
      : null;

  const lastAuthHydrationKeyRef = useRef<string | null>(null);

  // Re-hydrate shared catalog & PDA data once authenticated as authorized User or Admin
  useEffect(() => {
    if (!isAuthorizedSession || !sessionActorKey) return;
    if (lastAuthHydrationKeyRef.current === sessionActorKey) return;
    lastAuthHydrationKeyRef.current = sessionActorKey;

    let cancelled = false;
    const run = async () => {
      if (isStaticHostingMode()) {
        await ensureCloudCatalogHydrated(true, true).catch(() => {});
      }
      if (!cancelled) {
        await loadAllData();
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [isAuthorizedSession, sessionActorKey, loadAllData]);

  // Real-time Firestore listeners (catalog version for all, private PDA docs when Firebase Google user is active)
  useEffect(() => {
    if (!isAuthorizedSession) return;
    let active = true;

    const unsubCatalog = subscribeCloudCatalogVersion((cloudVersion) => {
      if (!active) return;
      const currentVersion = getLastCloudCatalogVersion() ?? 0;
      if (cloudVersion > currentVersion) {
        if (isStaticHostingMode()) {
          void ensureCloudCatalogHydrated(true, true).then(() => {
            if (active) void loadAllData();
          });
        } else {
          void loadAllData();
        }
      }
    });

    let unsubPdaConfig: (() => void) | null = null;
    let unsubPdaRecords: (() => void) | null = null;

    if (authUser) {
      unsubPdaConfig = subscribeCloudPdaConfig((remoteCfg) => {
        if (!active || !remoteCfg) return;
        setPdaConfig(remoteCfg);
      });

      let sawCloudRecords = false;
      unsubPdaRecords = subscribeCloudPdaRecords((remoteRecords) => {
        if (!active) return;
        if (remoteRecords.length > 0) {
          sawCloudRecords = true;
        }
        setPdaRecords((prev) => {
          if (remoteRecords.length === 0 && !sawCloudRecords) return prev;
          const byId = new Map<string, PdaSavedRecord>();
          for (const r of remoteRecords) byId.set(r.id, r);
          return Array.from(byId.values()).sort((a, b) =>
            (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
          );
        });
      });
    }

    return () => {
      active = false;
      unsubCatalog();
      if (unsubPdaConfig) unsubPdaConfig();
      if (unsubPdaRecords) unsubPdaRecords();
    };
  }, [isAuthorizedSession, authUser, customUser, loadAllData]);

  async function handleGoogleSignIn(loginHint?: string | null, forceSelectAccount = false) {
    await logoutCustomSession();
    await signInWithGoogleAccount(loginHint, forceSelectAccount);
  }

  async function handleCredentialsSignIn(username: string, password: string) {
    const loggedIn = await loginWithUsernamePassword(username, password);
    setGoogleAuthorizedRole(loggedIn.role);
    showToast(`Bienvenido, ${loggedIn.displayName}.`);
  }

  async function handleSignOut() {
    await Promise.all([
      logoutCustomSession().catch(() => {}),
      signOutGoogleWorkspace().catch(() => {}),
    ]);
    lastAuthHydrationKeyRef.current = null;
    setGoogleAuthorizedRole('public');
    setPdaRecords([]);
    showToast('Sesión cerrada.');
  }

  function handleEnterAsUser() {
    if (authorizedRole === 'user' || authorizedRole === 'admin') {
      setRequestedView('user');
    }
  }

  if (!isAuthorizedSession) {
    return (
      <MobileAccessGate
        authUser={authUser}
        authReady={authReady}
        checkingAccess={checkingAccess}
        authorizedRole={authorizedRole}
        requestedView={requestedView}
        inviteEmail={inviteEmail}
        inviteUsername={inviteUsername}
        onSignIn={handleGoogleSignIn}
        onCredentialsSignIn={handleCredentialsSignIn}
        onSignOut={handleSignOut}
        onEnterAsUser={handleEnterAsUser}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#072146] text-white flex flex-col items-center justify-center px-6">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#2DCCCD]">
          ISS Marine Services
        </div>
        <div className="text-2xl font-bold tracking-tight mt-1">ISS PDA Móvil</div>
        <div className="mt-5 h-1.5 w-36 rounded-full bg-white/15 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#2DCCCD] animate-pulse" />
        </div>
        <p className="mt-3 text-xs text-[#A6C8EB]">Cargando formulario y tarifas vigentes...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] text-[#072146] flex items-center justify-center px-5">
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#E2E8F0] p-6 shadow-sm text-center space-y-4">
          <div className="text-base font-bold text-[#072146]">No se pudo cargar la PDA</div>
          <p className="text-sm text-[#64748B]">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadAllData()}
            className="w-full min-h-[44px] rounded-xl bg-[#1973B8] text-white text-sm font-semibold hover:bg-[#1464A5] cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <MobilePdaWorkspace
        role={role}
        authUser={authUser}
        customUser={customUser}
        ports={ports}
        terminals={terminals}
        clsClients={clsClients}
        allTariffs={tariffs}
        settings={settings}
        defaultRoe={settings.defaultRoe || 19.5}
        pdaConfig={pdaConfig}
        savedRecords={pdaRecords}
        opsRates={pdaOpsRates}
        onPdaConfigChanged={setPdaConfig}
        onPdaRecordAdded={(rec) =>
          setPdaRecords((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)])
        }
        onPdaRecordUpdated={(rec) =>
          setPdaRecords((prev) => prev.map((r) => (r.id === rec.id ? rec : r)))
        }
        onPdaRecordDeleted={(id) =>
          setPdaRecords((prev) => prev.filter((r) => r.id !== id))
        }
        onOpsRateUpserted={(rate) =>
          setPdaOpsRates((prev) => {
            const exists = prev.some((r) => r.id === rate.id);
            return exists ? prev.map((r) => (r.id === rate.id ? rate : r)) : [rate, ...prev];
          })
        }
        onOpsRateDeleted={(id) =>
          setPdaOpsRates((prev) => prev.filter((r) => r.id !== id))
        }
        onMasterSheetUrlSaved={setSettings}
        onReloadAllData={loadAllData}
        onSignOut={handleSignOut}
        onNotify={showToast}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 lg:bottom-6 z-50 sm:max-w-md rounded-2xl bg-[#072146] text-white px-4 py-3 text-xs font-medium shadow-[0_8px_24px_rgba(7,33,70,0.28)] border border-white/10 print:hidden"
        >
          {toast}
        </div>
      )}
    </>
  );
}
