/**
 * frontend/src/App.tsx
 * 
 * Main application component with wouter-preact routing.
 * Handles authentication-based routing.
 *
 * Unauthenticated visitors get the public surface: the landing page at `/`
 * and the login page at `/login`. Authenticated operators get the CRM shell,
 * with `/admin/*` gated to the admin role and the prospect/agent/buyer surfaces
 * (`/leads`, `/prospects`, `/buyers`, `/import`, `/agents`, `/dialer`,
 * `/trash`) gated
 * to the operator's domain scopes (admins bypass — mirrors the backend
 * require_prospect_access / require_agent_access / require_buyer_access
 * dependencies). Any other path renders the custom NotFound page — standalone
 * for unauthenticated visitors, inside the Layout shell for authenticated
 * operators.
 */

import { useEffect, useState } from 'preact/hooks';
import { Route, Redirect, Switch } from 'wouter-preact';
import {
  isAuthenticated,
  isAdmin,
  canAccessProspects,
  canAccessAgents,
  canAccessBuyers,
  canAccessCalls,
  authState,
  getToken,
  fetchMe,
  isTrainingRestricted,
} from './lib/auth';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Leads } from './pages/Leads';
import { LeadDetail } from './pages/LeadDetail';
import { Agents } from './pages/Agents';
import { SharedInventory } from './pages/SharedInventory';
import { Work } from './pages/Work';
import { Workload } from './pages/Workload';
import { Prospects } from './pages/Prospects';
import { LeadImport } from './pages/LeadImport';
import { PowerDialer } from './pages/PowerDialer';
import { CalendarPage } from './pages/Calendar';
import { Calls } from './pages/Calls';
import { Analytics } from './pages/Analytics';
import { Deals } from './pages/Deals';
import { Trash } from './pages/Trash';
import { Documents } from './pages/Documents';
import { AdminTeam } from './pages/AdminTeam';
import { Billing } from './pages/Billing';
import { Buyers } from './pages/Buyers';
import { BuyerProfile } from './pages/BuyerProfile';
import { Marketing } from './pages/Marketing';
import { Unsubscribe } from './pages/Unsubscribe';
import { AccountSettings } from './pages/AccountSettings';
import { Messages } from './pages/Messages';
import { TrainingHome } from './pages/TrainingHome';
import { TrainingProgram } from './pages/TrainingProgram';
import { TrainingLesson } from './pages/TrainingLesson';
import { TrainingAdmin } from './pages/TrainingAdmin';
import { TrainingPreviewLesson, TrainingPreviewProgram } from './pages/TrainingPreview';
import { NotFound } from './pages/NotFound';
import { Layout } from './components/Layout';
import { WorkspaceHubRoute } from './components/containers/WorkspaceHubRoute';
import { loadSmsTemplates } from './hooks/useSmsTemplates';
import { loadPhase4Config, phase4Config } from './hooks/usePhase4Config';

import { TwilioVoiceProvider } from './context/TwilioVoiceContext';

/**
 * App component with conditional routing based on authentication
 */
export function App() {
  // Role/scope-gated routes must wait for the profile fetch, or an operator
  // reloading deep-linked into a gated page would bounce to /dashboard.
  const [profileChecked, setProfileChecked] = useState(false);

  // Sync state on initial load
  useEffect(() => {
    const token = getToken();
    if (token) {
      authState.value = { ...authState.value, token, isAuthenticated: true };
      // Hydrate the operator profile (role, scopes, org) for UI gating.
      fetchMe().finally(() => setProfileChecked(true));
    } else {
      setProfileChecked(true);
    }
  }, []);

  const loggedIn = isAuthenticated.value;
  const phase4 = phase4Config.value;

  useEffect(() => {
    if (loggedIn && authState.value.profile) {
      void loadPhase4Config();
    }
  }, [loggedIn, authState.value.profile]);

  // Hydrate the SMS template registry the pickers read. Best-effort: a failure
  // leaves the static fallback (lib/smsTemplates.ts) in place. Skipped for
  // training-restricted employees (no production API calls).
  useEffect(() => {
    if (loggedIn && authState.value.profile && !isTrainingRestricted.value) {
      void loadSmsTemplates().catch(() => {});
    }
  }, [loggedIn, isTrainingRestricted.value]);

  if (!loggedIn) {
    return (
      <Switch>
        <Route path="/login"><Login /></Route>
        {/* Public marketing-email unsubscribe landing page. */}
        <Route path="/unsubscribe"><Unsubscribe /></Route>
        <Route path="/"><Landing /></Route>
        <Route><NotFound standalone /></Route>
      </Switch>
    );
  }

  // Wait for profile hydration before rendering any authenticated shell. This
  // prevents a training-restricted employee from briefly mounting production
  // layout/dashboard hooks (and firing production API calls) right after login
  // before /api/auth/me reports training_restricted=true.
  if (!profileChecked || (loggedIn && !authState.value.profile)) {
    return (
      <div class="min-h-screen flex items-center justify-center bg-base-200">
        <span class="loading loading-spinner loading-lg text-primary"></span>
      </div>
    );
  }

  // DBA Academy onboarding gate: employees with incomplete mandatory training
  // are confined to /training. Every other route redirects back to /training;
  // the backend independently blocks production API endpoints.
  if (isTrainingRestricted.value) {
    return (
      <Layout restricted>
        <Switch>
          <Route path="/training/programs/:programId">
            {(params) => <TrainingProgram programId={params!.programId} />}
          </Route>
          <Route path="/training/lessons/:lessonId">
            {(params) => <TrainingLesson lessonId={params!.lessonId} />}
          </Route>
          <Route path="/training"><TrainingHome /></Route>
          <Route><Redirect to="/training" /></Route>
        </Switch>
      </Layout>
    );
  }

  return (
    <TwilioVoiceProvider>
      <Layout>
        <Switch>
          <Route path="/dashboard"><Dashboard /></Route>
          {/* Phase 5E departmental workspace hubs. Visibility is resolved from
              the canonical workspace context; disabled context redirects to
              the existing dashboard behavior. */}
          <Route path="/workspaces/:slug">
            {(params) => <WorkspaceHubRoute slug={params!.slug} />}
          </Route>
          {/* Logged-in operators have no business on the login page — send
              them to the dashboard instead of the 404 catch-all. */}
          <Route path="/login"><Redirect to="/dashboard" /></Route>
          {/* Prospect domain — hidden from operators without prospect scope
              (the backend 403s these API calls anyway; the guard keeps the
              UI from rendering a permanently broken page). */}
          <Route path="/leads">
            {canAccessProspects.value ? <Leads /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/leads/:id">
            {(params) => canAccessProspects.value ? <LeadDetail params={params!} /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/prospects">
            {canAccessProspects.value ? <Prospects /> : <Redirect to="/dashboard" />}
          </Route>
          {/* Buyer/disposition domain — independent of prospect access
              (Task 0.8; mirrors require_buyer_access). */}
          <Route path="/buyers">
            {canAccessBuyers.value ? <Buyers /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/buyers/:id">
            {(params) => canAccessBuyers.value ? <BuyerProfile params={params!} /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/import">
            {canAccessProspects.value ? <LeadImport /> : <Redirect to="/dashboard" />}
          </Route>
          {/* Agent domain */}
          <Route path="/agents">
            {canAccessAgents.value ? <Agents /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/inventory">
            {canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value
              ? <SharedInventory />
              : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/work">
            {canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value
              ? <Work />
              : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/workload">
            {isAdmin.value || authState.value.profile?.role === 'manager'
              ? <Workload />
              : <Redirect to="/dashboard" />}
          </Route>
          {/* The dialer serves all three domains; the ?type= param picks the
              scope to check (defaults to prospect, matching the page). */}
          <Route path="/dialer/:listId">
            {(params) => {
              const dialerType = (new URLSearchParams(window.location.search).get('type') || 'prospect').toLowerCase();
              const allowed = dialerType === 'agent'
                ? canAccessAgents.value
                : dialerType === 'buyer'
                  ? canAccessBuyers.value
                  : canAccessProspects.value;
              return allowed ? <PowerDialer listId={params?.listId} /> : <Redirect to="/dashboard" />;
            }}
          </Route>
          <Route path="/calendar"><CalendarPage /></Route>
          <Route path="/calls">
            {canAccessCalls.value ? <Calls /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/analytics"><Analytics /></Route>
          <Route path="/performance">
            {phase4.loaded && phase4.enabled ? <Analytics /> : <Redirect to="/analytics" />}
          </Route>
          <Route path="/deals">
            {!phase4.loaded
              ? <div class="p-8 flex justify-center"><span class="loading loading-spinner loading-lg text-primary"></span></div>
              : phase4.enabled && (canAccessProspects.value || canAccessBuyers.value)
                ? <Deals />
                : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/documents"><Documents /></Route>
          {/* Trash mixes all three domains — visible with any scope; the page
              itself filters its sections by scope. */}
          <Route path="/trash">
            {canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value ? <Trash /> : <Redirect to="/dashboard" />}
          </Route>
          {/* Messages mixes all domains; the kind tabs are filtered inside
              by the caller's scopes (and the backend filters threads). */}
          <Route path="/messages">
            {canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value ? <Messages /> : <Redirect to="/dashboard" />}
          </Route>
          {/* Account Settings is available to every authenticated role —
              cold callers need API keys for the bookmarklet too. */}
          <Route path="/settings"><AccountSettings /></Route>
          <Route path="/admin/team">
            {isAdmin.value ? <AdminTeam /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/admin/billing">
            {isAdmin.value ? <Billing /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/admin/buyers">
            {isAdmin.value ? <Redirect to="/buyers" /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/marketing">
            {isAdmin.value ? <Marketing /> : <Redirect to="/dashboard" />}
          </Route>
          {/* DBA Academy — intentionally absent from main navigation; reached
              directly at /training by qualified employees and admins. */}
          <Route path="/training/programs/:programId">
            {(params) => <TrainingProgram programId={params!.programId} />}
          </Route>
          <Route path="/training/lessons/:lessonId">
            {(params) => <TrainingLesson lessonId={params!.lessonId} />}
          </Route>
          <Route path="/training/admin/preview/programs/:programId">
            {(params) =>
              isAdmin.value ? (
                <TrainingPreviewProgram programId={params!.programId} />
              ) : (
                <Redirect to="/training" />
              )
            }
          </Route>
          <Route path="/training/admin/preview/lessons/:lessonId">
            {(params) =>
              isAdmin.value ? (
                <TrainingPreviewLesson lessonId={params!.lessonId} />
              ) : (
                <Redirect to="/training" />
              )
            }
          </Route>
          <Route path="/training/admin">
            {isAdmin.value ? <TrainingAdmin /> : <Redirect to="/training" />}
          </Route>
          <Route path="/training"><TrainingHome /></Route>
          {/* Public unsubscribe page — reachable while signed in too. */}
          <Route path="/unsubscribe"><Unsubscribe /></Route>
          <Route path="/"><Redirect to="/dashboard" /></Route>
          <Route><NotFound /></Route>
        </Switch>
      </Layout>
    </TwilioVoiceProvider>
  );
}
