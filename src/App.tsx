/**
 * frontend/src/App.tsx
 * 
 * Main application component with wouter-preact routing.
 * Handles authentication-based routing.
 */

import { useEffect } from 'preact/hooks';
import { Route, Redirect } from 'wouter-preact';
import { isAuthenticated, authState, getToken } from './lib/auth';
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
import { Layout } from './components/Layout';

import { TwilioVoiceProvider } from './context/TwilioVoiceContext';

/**
 * App component with conditional routing based on authentication
 */
export function App() {
  // Sync state on initial load
  useEffect(() => {
    const token = getToken();
    if (token) {
      authState.value = { ...authState.value, token, isAuthenticated: true };
    }
  }, []);

  const loggedIn = isAuthenticated.value;

  if (!loggedIn) {
    return <Login />;
  }

  return (
    <TwilioVoiceProvider>
      <Layout>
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
        <Route path="/"><Redirect to="/dashboard" /></Route>
      </Layout>
    </TwilioVoiceProvider>
  );
}