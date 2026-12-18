// Runs in a worker thread: executes SQL on Turso with the official async client and wakes the main thread
// (which waits in server/turso.js) when the answer is ready.
const { workerData } = require('worker_threads');
const { createClient } = require('@libsql/client');

const { url, authToken, port, shared } = workerData;
const flag = new Int32Array(shared);
const client = createClient({ url, authToken });

port.on('message', async (m) => {
  let out;
  try {
    if (m.op === 'exec') {
      await client.executeMultiple(m.sql);
      out = { result: null };
    } else {
      const r = await client.execute({ sql: m.sql, args: m.args });
      out = { result: {
        rows: r.rows.map((row) => Object.fromEntries(r.columns.map((col, i) => [col, row[i]]))),
        changes: r.rowsAffected,
        lastInsertRowid: r.lastInsertRowid == null ? null : Number(r.lastInsertRowid),
      } };
    }
  } catch (e) {
    out = { error: e.message, code: e.code };
  }
  port.postMessage(out);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
});
