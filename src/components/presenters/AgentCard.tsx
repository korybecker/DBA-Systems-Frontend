/**
 * frontend/src/components/presenters/AgentCard.tsx
 *
 * Pure UI presenter for the Agent / Broker card on the Lead Detail page.
 * Renders agent details (name, connection_status badge, tel: and sms: links)
 * or a "Direct to Seller" empty state when no agent is available.
 *
 * Styled exclusively with DaisyUI and Tailwind utility classes.
 */

import type { Agent } from '../../lib/types';
import { CallButton } from '../common/CallButton';

export interface AgentCardProps {
  agent: Agent | null;
}

export function AgentCard({ agent }: AgentCardProps) {
  if (!agent) {
    return (
      <div class="card bg-base-100 shadow">
        <div class="card-body">
          <h3 class="card-title text-lg">Agent / Broker</h3>
          <p class="text-base-content/60 italic">Direct to Seller</p>
        </div>
      </div>
    );
  }

  return (
    <div class="card bg-base-100 shadow">
      <div class="card-body">
        <h3 class="card-title text-lg">Agent / Broker</h3>
        <p class="font-semibold text-xl">{agent.full_name}</p>
        <div class="badge badge-primary mt-1 mb-3">{agent.connection_status}</div>
        <div class="flex flex-col gap-2">
          <CallButton
            phoneNumber={agent.phone}
            label={agent.phone}
            size="sm"
            className="btn-outline w-full"
            metadata={{ agentId: agent.id }}
          />
          <a
            href={`sms:+1${agent.phone}?body=Hi%20${encodeURIComponent(agent.full_name.split(' ')[0])}%2C`}
            class="btn btn-sm btn-outline w-full"
          >
            SMS
          </a>
        </div>
      </div>
    </div>
  );
}
