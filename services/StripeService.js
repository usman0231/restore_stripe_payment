const Stripe = require('stripe');
const TimeLine = require('./TimeLine');
const { Worker } = require('worker_threads');
const os = require('os');
const path = require('path');

const PARALLEL = 25;
const TIMEOUT = 60000; // 60 sec
const MAX_RETRIES = 5;
const WORKER_COUNT = os.cpus().length * 2;

console.log(`System: ${os.cpus().length} CPUs | ${Math.round(os.totalmem() / 1024 / 1024 / 1024)}GB RAM`);

// Timeout wrapper
const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms))
]);

// Sleep
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Create daily chunks
const createChunks = (fromDate, toDate) => {
  const DAY = 86400;
  const chunks = [];
  let start = fromDate;
  while (start < toDate) {
    const end = Math.min(start + DAY - 1, toDate);
    chunks.push({ gte: start, lte: end, idx: chunks.length });
    start = end + 1;
  }
  return chunks;
};

// Fetch one chunk - ALL PAGES with detailed logging
const CHUNK_TIMEOUT = 180000; // 3 min max per chunk

const fetchChunk = async (stripe, chunk) => {
  const data = [];
  let startingAfter = null;
  let hasMore = true;
  let page = 0;
  const chunkStart = Date.now();

  while (hasMore) {
    // Check chunk timeout
    if (Date.now() - chunkStart > CHUNK_TIMEOUT) {
      console.log(`\n  ⏰ Chunk ${chunk.idx} timeout (3min) - got ${data.length} records so far`);
      return { idx: chunk.idx, data, failed: true, pages: page };
    }

    let success = false;

    for (let retry = 0; retry < MAX_RETRIES; retry++) {
      try {
        const res = await withTimeout(
          stripe.charges.list({
            created: { gte: chunk.gte, lte: chunk.lte },
            limit: 100,
            ...(startingAfter && { starting_after: startingAfter })
          }),
          TIMEOUT
        );

        data.push(...res.data);
        hasMore = res.has_more;
        if (hasMore && res.data.length > 0) {
          startingAfter = res.data[res.data.length - 1].id;
        }
        page++;
        success = true;
        break;
      } catch (err) {
        const errMsg = err.message || err.type || 'Unknown';
        console.log(`\n  ❌ Chunk ${chunk.idx} page ${page} - ${errMsg} - retry ${retry + 1}/${MAX_RETRIES}`);
        await sleep(2000 * (retry + 1));
      }
    }

    if (!success) {
      console.log(`\n  🔴 FAILED: Chunk ${chunk.idx} after ${MAX_RETRIES} retries`);
      return { idx: chunk.idx, data, failed: true, pages: page };
    }
  }

  return { idx: chunk.idx, data, failed: false, pages: page };
};

// ==================== MAIN ====================
const StripeService = async (sk_key) => {
  const { fromDate, toDate } = await TimeLine();
  const stripe = new Stripe(sk_key);
  const chunks = createChunks(fromDate, toDate);

  console.log('═'.repeat(60));
  console.log(`STRIPE SERVICE`);
  console.log(`Date: ${new Date(fromDate * 1000).toLocaleDateString()} → ${new Date(toDate * 1000).toLocaleDateString()}`);
  console.log(`Chunks: ${chunks.length} | Parallel: ${PARALLEL} | Timeout: ${TIMEOUT/1000}s`);
  console.log('═'.repeat(60));

  const t1 = Date.now();
  const results = [];
  const failed = [];
  let queueIdx = 0;
  let done = 0;
  let totalRecords = 0;
  const activeChunks = new Set();

  const worker = async (workerId) => {
    while (true) {
      const myIdx = queueIdx;
      if (myIdx >= chunks.length) break;
      queueIdx++;

      activeChunks.add(myIdx);
      const result = await fetchChunk(stripe, chunks[myIdx]);
      activeChunks.delete(myIdx);

      results[myIdx] = result.data;
      totalRecords += result.data.length;
      done++;

      if (result.failed) {
        failed.push(myIdx);
      }

      // Progress
      const pct = Math.round((done / chunks.length) * 100);
      const elapsed = ((Date.now() - t1) / 1000).toFixed(1);
      process.stdout.write(`\r  Progress: ${done}/${chunks.length} (${pct}%) | Records: ${totalRecords.toLocaleString()} | Time: ${elapsed}s    `);
    }
  };

  // Monitor - shows stuck chunks every 30 sec
  const monitor = setInterval(() => {
    if (activeChunks.size > 0 && done < chunks.length) {
      const active = Array.from(activeChunks).sort((a, b) => a - b);
      console.log(`\n  ⏳ Active chunks: [${active.join(', ')}] - waiting...`);
    }
  }, 30000);

  console.log('\nFetching...');
  await Promise.all(Array(Math.min(PARALLEL, chunks.length)).fill().map((_, i) => worker(i)));
  clearInterval(monitor);
  console.log('\n');

  // Summary
  const fetchTime = ((Date.now() - t1) / 1000).toFixed(2);
  console.log(`Fetch complete: ${totalRecords.toLocaleString()} records in ${fetchTime}s`);

  if (failed.length > 0) {
    console.log(`\n⚠️  FAILED CHUNKS: ${failed.length}`);
    console.log(`   Chunks: ${failed.slice(0, 20).join(', ')}${failed.length > 20 ? '...' : ''}`);
    console.log(`   Data from failed chunks may be incomplete!`);
  }

  const allCharges = results.flat();

  if (allCharges.length === 0) {
    console.log('No records found');
    return [];
  }

  // TRANSFORM
  console.log(`\nTransforming ${allCharges.length.toLocaleString()} records...`);
  const t2 = Date.now();

  const batchSize = Math.ceil(allCharges.length / WORKER_COUNT);
  const batches = [];
  for (let i = 0; i < allCharges.length; i += batchSize) {
    batches.push(allCharges.slice(i, i + batchSize));
  }

  const transformResults = await Promise.all(batches.map(batch =>
    new Promise((resolve, reject) => {
      const w = new Worker(path.join(__dirname, 'transformWorker.js'), { workerData: { charges: batch } });
      w.on('message', d => { w.terminate(); resolve(d); });
      w.on('error', reject);
    })
  ));

  const transformed = transformResults.flat();
  const transformTime = ((Date.now() - t2) / 1000).toFixed(2);

  console.log(`Transform: ${transformTime}s`);
  console.log('\n' + '═'.repeat(60));
  console.log(`✅ TOTAL: ${transformed.length.toLocaleString()} records`);
  console.log(`⏱️  Time: ${((Date.now() - t1) / 1000).toFixed(2)}s`);
  if (failed.length > 0) {
    console.log(`⚠️  Warning: ${failed.length} chunks failed - data may be incomplete`);
  }
  console.log('═'.repeat(60));

  return transformed;
};

module.exports = { StripeService };
