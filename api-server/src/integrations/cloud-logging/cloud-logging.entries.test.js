const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLogFilter, compareLogs, mapLogEntry, quote } = require('./cloud-logging.entries');

const str = (stringValue) => ({ stringValue, kind: 'stringValue' });
const num = (numberValue) => ({ numberValue, kind: 'numberValue' });

function makeEntry(insertId, fields, extra = {}) {
    return {
        ...extra,
        insertId,
        timestamp: { seconds: '1700000000', nanos: 5000000 },
        jsonPayload: { fields },
    };
}

test('maps a structured entry to the client log shape', () => {
    const log = mapLogEntry(
        makeEntry('abc', {
            message: str('hello'),
            log_source: str('tiny-vercel-builder'),
            project: str('my-app'),
            deployment_id: str('dep-1'),
            stage: str('upload'),
            category: str('storage'),
            level: str('upload'),
            emitted_at: str('2026-01-01T00:00:00.000Z'),
            seq: num(4),
            total: num(9),
        }, {
            severity: 'INFO',
            labels: {
                'run.googleapis.com/execution_name': 'tiny-vercel-abc',
                'run.googleapis.com/task_attempt': '0',
                instanceId: 'not-exposed',
            },
        })
    );
    assert.deepEqual(log, {
        event_id: 'abc',
        deployment_id: 'dep-1',
        project: 'my-app',
        project_id: 'my-app',
        stage: 'upload',
        category: 'storage',
        level: 'upload',
        log: 'hello',
        timestamp: '2026-01-01T00:00:00.000Z',
        seq: 4,
        severity: 'INFO',
        execution: 'tiny-vercel-abc',
        attempt: 0,
        meta: { total: 9 },
    });
});

test('falls back to the entry timestamp and defaults', () => {
    const log = mapLogEntry(makeEntry('abc', { message: str('') }));
    assert.equal(log.timestamp, '2023-11-14T22:13:20.005Z');
    assert.equal(log.stage, 'build');
    assert.equal(log.log, '');
    assert.equal(log.severity, null);
    assert.equal(log.execution, null);
    assert.equal(log.attempt, null);
    assert.deepEqual(log.meta, {});
});

test('orders same-millisecond logs by sequence', () => {
    const timestamp = '2026-01-01T00:00:00.000Z';
    const logs = [
        { timestamp, seq: 10 },
        { timestamp, seq: 2 },
        { timestamp: '2025-12-31T23:59:59.999Z', seq: 50 },
    ];
    assert.deepEqual(logs.sort(compareLogs).map((log) => log.seq), [50, 2, 10]);
});

test('builds a filter with extra clauses and escaped values', () => {
    const filter = buildLogFilter(`jsonPayload.deployment_id=${quote('a"b')}`);
    assert.match(filter, /^resource\.type="cloud_run_job" AND /);
    assert.match(filter, /run\.googleapis\.com%2Fstdout"/);
    assert.ok(filter.endsWith('jsonPayload.deployment_id="a\\"b"'));
});
