import { createDeliveryPlan } from './destination-registry.mjs';

// This is intentionally a preparation-only orchestrator. It gives the UI a
// single mixed-provider operation model without risking duplicate live posts
// until a durable delivery store and reconciliation are enabled.
export function prepareUnifiedPublishing({ operationId, destinations, mode, dueAt, timezone }) {
  if (!operationId || !Array.isArray(destinations) || !destinations.length) {
    const error = new Error('Select at least one publishing destination.'); error.code = 'INVALID_INPUT'; throw error;
  }
  const deliveries = createDeliveryPlan({ operationId, destinations, mode, dueAt, timezone });
  const providers = [...new Set(deliveries.map(item => `${item.provider}:${item.connectionId}`))];
  return { operationId, safeToDeliver: providers.length <= 1, deliveries, providers,
    warning: providers.length > 1 ? 'Mixed-provider delivery is prepared but not sent. Durable server-side delivery tracking and reconciliation are required before live mixed-provider publishing can be enabled.' : null };
}
