// Shared between browser and server bundles (no Node imports here).
export const purchaseEventId = (orderId: string) => `purchase-${orderId}`;
