/**
 * frontend/src/components/presenters/AgentCard.tsx
 *
 * Pure UI presenter for the Agent / Broker card on the Lead Detail page.
 * Renders agent details (name, connection_status badge, call button, and an
 * in-app "Text" link that opens the /messages thread for this agent — the
 * native sms: deep link was replaced by the in-app chat surface).
 *
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import type { Agent } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { Badge, Card, CardBody, CardTitle } from '../ui';

export interface AgentCardProps {
  agent: Agent | null;
}

export function AgentCard({ agent }: AgentCardProps) {
  if (!agent) {
    return (
      <Card>
        <CardBody>
          <CardTitle>Agent / Broker</CardTitle>
          <p class="text-base-content/60 italic">Direct to Seller</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardBody>
        <CardTitle>Agent / Broker</CardTitle>
        <p class="font-semibold text-xl">{agent.full_name}</p>
        <Badge variant="primary" className="mt-1 mb-3">{agent.connection_status}</Badge>
        <div class="flex flex-col gap-2">
          <CallButton
            phoneNumber={agent.phone}
            label={agent.phone}
            size="sm"
            className="btn-outline w-full"
            metadata={{ agentId: agent.id }}
          />
          <Link
            href={`/messages?contact=agent:${encodeURIComponent(agent.id)}&name=${encodeURIComponent(agent.full_name)}&phone=${encodeURIComponent(agent.phone)}`}
            class="btn btn-sm btn-outline w-full"
          >
            💬 Text
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
