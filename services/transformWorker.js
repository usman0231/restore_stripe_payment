const { parentPort, workerData } = require('worker_threads');

// Skip if init call
if (workerData.init) {
  process.exit(0);
}

const { charges } = workerData;

// Pre-allocate result array (faster than push)
const len = charges.length;
const transformed = new Array(len);

// Unrolled loop for maximum speed
for (let i = 0; i < len; i++) {
  const c = charges[i];
  transformed[i] = {
    charge_id: c.id,
    payment_intent: c.payment_intent,
    amount: c.amount * 0.01,  // Multiplication faster than division
    currency: c.currency,
    metadata: c.metadata,
    status: c.status,
    refunded: c.refunded,
    amount_refunded: c.amount_refunded,
    billing_details: c.billing_details,
    customer: c.customer,
    created: c.created
  };
}

// Send results back to main thread
parentPort.postMessage(transformed);
