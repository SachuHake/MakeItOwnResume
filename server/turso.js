// Turso cloud database with the same synchronous API the app uses with node:sqlite: db.prepare(sql).get / .all / .run and db.exec.
// The official client is async, so it runs in a worker thread (server/turso-worker.js) and each call here waits for its answer
// (Atomics.wait). From a server in the same region as the database a call takes a few milliseconds.
const path = require('path');
const { Worker, MessageChannel, receiveMessageOnPort } = require('worker_threads');

const TIMEOUT_MS = 30000;

function openTurso(url, authToken) {
  const shared = new SharedArrayBuffer(4);
  const flag = new Int32Array(shared);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(path.join(__dirname, 'turso-worker.js'), { workerData: { url, authToken, port: port2, shared }, transferList: [port2] });
  worker.unref();
  port1.unref();

  // undefined -> NULL and true/false -> 1/0, as node:sqlite callers expect.
  const clean = (args) => args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a));

  function call(op, sql, args = []) {
    Atomics.store(flag, 0, 0);
    port1.postMessage({ op, sql, args: clean(args) });
    if (Atomics.wait(flag, 0, 0, TIMEOUT_MS) === 'timed-out') throw new Error('Database did not answer in time (Turso).');
    const msg = receiveMessageOnPort(port1);
    if (!msg) throw new Error('No answer from the database worker.');
    if (msg.message.error) {
      const e = new Error(msg.message.error);
      if (msg.message.code) e.code = msg.message.code;
      throw e;
    }
    return msg.message.result;
  }

  return {
    exec(sql) { call('exec', sql); },
    prepare(sql) {
      return {
        get: (...args) => call('query', sql, args).rows[0],
        all: (...args) => call('query', sql, args).rows,
        run: (...args) => { const r = call('query', sql, args); return { changes: r.changes, lastInsertRowid: r.lastInsertRowid }; },
      };
    },
  };
}

module.exports = { openTurso };
