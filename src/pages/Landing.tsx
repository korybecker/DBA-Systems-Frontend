/**
 * frontend/src/pages/Landing.tsx
 *
 * Public landing page for app.drivenbyassets.com.
 * Hero with two primary actions — Sign In and Create Organization — plus a
 * short feature overview. Organization signup runs through OrgSignupModal
 * and ends at the PoC-locked PendingApproval screen.
 */

import { useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { Button, ThemeSelector } from '../components/ui';
import { OrgSignupModal } from '../components/OrgSignupModal';
import { PendingApproval } from './PendingApproval';

const FEATURES = [
  {
    icon: '📌',
    title: 'List Claiming',
    description: 'Callers claim up to two campaign lists at a time. Clear ownership means zero dialer collisions across your team.',
  },
  {
    icon: '📞',
    title: 'Power Dialer',
    description: 'Purpose-built prospect and agent dialers with dispositions, follow-up scheduling, and call recording built in.',
  },
  {
    icon: '👥',
    title: 'Team Management',
    description: 'Admins create employee accounts, assign dialer access scopes, and release claimed lists from one simple page.',
  },
];

export function Landing() {
  const [, setLocation] = useLocation();
  const [isSignupOpen, setIsSignupOpen] = useState(false);
  const [pendingOrgName, setPendingOrgName] = useState<string | null>(null);

  // PoC global lock screen after a successful registration.
  if (pendingOrgName) {
    return (
      <PendingApproval
        organizationName={pendingOrgName}
        onBack={() => setPendingOrgName(null)}
      />
    );
  }

  return (
    <div class="min-h-screen bg-base-200 flex flex-col">
      {/* Top Navbar */}
      <div class="navbar bg-base-100 shadow-sm sticky top-0 z-50">
        <div class="navbar-start">
          <span class="btn btn-ghost text-xl font-bold">DBA System</span>
        </div>
        <div class="navbar-end gap-2">
          <ThemeSelector />
          <Button variant="ghost" onClick={() => setLocation('/login')}>
            Sign In
          </Button>
          <Button onClick={() => setIsSignupOpen(true)}>
            Create Organization
          </Button>
        </div>
      </div>

      {/* Hero */}
      <div class="hero flex-grow bg-gradient-to-br from-base-200 via-base-200 to-primary/10">
        <div class="hero-content text-center max-w-3xl py-16">
          <div>
            <div class="badge badge-primary badge-outline mb-4">Private Preview</div>
            <h1 class="text-5xl font-bold leading-tight">
              Acquisitions, <span class="text-primary">Engineered.</span>
            </h1>
            <p class="py-6 text-lg text-base-content/70 max-w-xl mx-auto">
              The acquisition and offer engine for real estate wholesaling teams —
              campaign lists, power dialing, and offer generation in one workspace.
            </p>
            <div class="flex flex-col sm:flex-row gap-3 justify-center">
              <Button size="lg" onClick={() => setIsSignupOpen(true)}>
                Create Organization
              </Button>
              <Button size="lg" variant="neutral" outline onClick={() => setLocation('/login')}>
                Sign In
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Cards */}
      <div class="bg-base-100 border-t border-base-300">
        <div class="max-w-5xl mx-auto px-4 py-14 grid gap-6 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} class="card bg-base-200 shadow-sm">
              <div class="card-body">
                <div class="text-3xl mb-2">{feature.icon}</div>
                <h2 class="card-title text-lg">{feature.title}</h2>
                <p class="text-sm text-base-content/70">{feature.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <footer class="footer footer-center p-6 bg-base-100 border-t border-base-300 text-base-content/50 text-sm">
        <aside>
          <p>© {new Date().getFullYear()} Driven By Assets. All rights reserved.</p>
        </aside>
      </footer>

      <OrgSignupModal
        open={isSignupOpen}
        onClose={() => setIsSignupOpen(false)}
        onSuccess={(orgName) => {
          setIsSignupOpen(false);
          setPendingOrgName(orgName);
        }}
      />
    </div>
  );
}
