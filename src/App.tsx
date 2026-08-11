/**
 * frontend/src/App.tsx
 * 
 * Main application component with wouter-preact routing.
 * Handles authentication-based routing.
 *
 * Unauthenticated visitors get the public surface: the landing page at `/`
 * and the login page at `/login`. Authenticated operators get the CRM shell,
 * with `/admin/team` gated to the ADMIN role.
 */

import { useEffect, useState } from 'preact/hooks';
import { Route, Redirect, Switch } from 'wouter-preact';
import { isAuthenticated, isAdmin, authState, getToken, fetchMe } from './lib/auth';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Leads } from './pages/Leads';
import { LeadDetail } from './pages/LeadDetail';
import { Agents } from './pages/Agents';
import { Prospects } from './pages/Prospects';
import { LeadImport } from './pages/LeadImport';
import { PowerDialer } from './pages/PowerDialer';
import { CalendarPage } from './pages/Calendar';
import { Analytics } from './pages/Analytics';
import { Trash } from './pages/Trash';
import { AdminTeam } from './pages/AdminTeam';
import { Billing } from './pages/Billing';
import { AccountSettings } from './pages/AccountSettings';
import { Layout } from './components/Layout';

import { TwilioVoiceProvider } from './context/TwilioVoiceContext';

/**
 * App component with conditional routing based on authentication
 */
export function App() {
  // Role-gated routes (/admin/team) must wait for the profile fetch, or an
  // admin reloading deep-linked into /admin/team would bounce to /dashboard.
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

  if (!loggedIn) {
    return (
      <Switch>
        <Route path="/login"><Login /></Route>
        <Route path="/"><Landing /></Route>
        <Route><Redirect to="/" /></Route>
      </Switch>
    );
  }

  if (!profileChecked) {
    return (
      <div class="min-h-screen flex items-center justify-center bg-base-200">
        <span class="loading loading-spinner loading-lg text-primary"></span>
      </div>
    );
  }

  return (
    <TwilioVoiceProvider>
      <Layout>
        <Switch>
          <Route path="/dashboard"><Dashboard /></Route>
          <Route path="/leads"><Leads /></Route>
          <Route path="/leads/:id">{(params) => <LeadDetail params={params!} />}</Route>
          <Route path="/agents"><Agents /></Route>
          <Route path="/prospects"><Prospects /></Route>
          <Route path="/import"><LeadImport /></Route>
          <Route path="/dialer/:listId">{(params) => <PowerDialer listId={params?.listId} />}</Route>
          <Route path="/calendar"><CalendarPage /></Route>
          <Route path="/analytics"><Analytics /></Route>
          <Route path="/trash"><Trash /></Route>
          {/* Account Settings is available to every authenticated role —
              cold callers need API keys for the bookmarklet too. */}
          <Route path="/settings"><AccountSettings /></Route>
          <Route path="/admin/team">
            {isAdmin.value ? <AdminTeam /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/admin/billing">
            {isAdmin.value ? <Billing /> : <Redirect to="/dashboard" />}
          </Route>
          <Route path="/"><Redirect to="/dashboard" /></Route>
          <Route><Redirect to="/dashboard" /></Route>
        </Switch>
      </Layout>
    </TwilioVoiceProvider>
  );
}
