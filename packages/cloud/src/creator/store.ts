import { randomUUID } from 'node:crypto';
import { getRawLibsqlClient } from '@content-lab/core';
import type { ProductionRecord, Brief } from './model.js';

const db = getRawLibsqlClient;
const day = 86400000;
export type SavedRecord = { record: ProductionRecord; revision: number };

export async function readDesk(ws: string) {
  const [items, reports, schedule] = await db().batch(
    [
      {
        sql: 'SELECT body,revision FROM creator_records WHERE workspace_id=? ORDER BY updated DESC',
        args: [ws],
      },
      {
        sql: 'SELECT body FROM creator_reports WHERE workspace_id=? AND created>? ORDER BY created DESC LIMIT 4',
        args: [ws, Date.now() - 28 * day],
      },
      {
        sql: 'SELECT enabled,due FROM creator_schedule WHERE workspace_id=?',
        args: [ws],
      },
    ],
    'read',
  );
  return {
    records: items!.rows.map((r) => ({
      record: JSON.parse(String(r.body)) as ProductionRecord,
      revision: Number(r.revision),
    })),
    reports: reports!.rows.map((r) => JSON.parse(String(r.body)) as Brief),
    enabled: !!schedule!.rows[0]?.enabled,
    due: Number(schedule!.rows[0]?.due ?? 0),
  };
}
export async function writeRecord(
  ws: string,
  record: ProductionRecord,
  revision: number,
) {
  const body = JSON.stringify(record);
  const result = await db().execute(
    revision === 0
      ? {
          sql: 'INSERT OR IGNORE INTO creator_records(workspace_id,id,revision,updated,body) VALUES (?,?,1,?,?)',
          args: [ws, record.id, Date.now(), body],
        }
      : {
          sql: 'UPDATE creator_records SET body=?,updated=?,revision=revision+1 WHERE workspace_id=? AND id=? AND revision=?',
          args: [body, Date.now(), ws, record.id, revision],
        },
  );
  return result.rowsAffected === 1;
}
export async function deleteRecord(ws: string, id: string, revision: number) {
  return (
    (
      await db().execute({
        sql: 'DELETE FROM creator_records WHERE workspace_id=? AND id=? AND revision=?',
        args: [ws, id, revision],
      })
    ).rowsAffected === 1
  );
}
export async function setWeekly(ws: string, enable: boolean) {
  await db().execute({
    sql: `INSERT INTO creator_schedule(workspace_id,enabled) VALUES (?,?)
    ON CONFLICT(workspace_id) DO UPDATE SET enabled=excluded.enabled,
    lease=NULL,lease_until=0`,
    args: [ws, enable ? 1 : 0],
  });
}
export async function dueDesks() {
  const now = Date.now();
  await db().execute({
    sql: 'DELETE FROM creator_reports WHERE created<=?',
    args: [now - 28 * day],
  });
  return (
    await db().execute({
      sql: 'SELECT workspace_id FROM creator_schedule WHERE enabled=1 AND due<=? AND lease_until<=? ORDER BY due LIMIT 10',
      args: [now, now],
    })
  ).rows.map((r) => String(r.workspace_id));
}
export async function refreshDesk(
  ws: string,
  scheduled: boolean,
  compute: () => Promise<Brief>,
) {
  const now = Date.now(),
    lease = randomUUID();
  if (!scheduled)
    await db().execute({
      sql: 'INSERT OR IGNORE INTO creator_schedule(workspace_id) VALUES (?)',
      args: [ws],
    });
  const claim = await db().execute({
    sql: `UPDATE creator_schedule SET lease=?,lease_until=? WHERE workspace_id=? AND lease_until<=?
    AND (?=0 OR (enabled=1 AND due<=?))`,
    args: [lease, now + 300000, ws, now, scheduled ? 1 : 0, now],
  });
  if (!claim.rowsAffected) return false;
  try {
    const report = await compute();
    const [write] = await db().batch(
      [
        {
          sql: `INSERT INTO creator_reports(workspace_id,created,body) SELECT workspace_id,?,? FROM creator_schedule WHERE workspace_id=? AND lease=?`,
          args: [now, JSON.stringify(report), ws, lease],
        },
        {
          sql: `UPDATE creator_schedule SET due=?,lease=NULL,lease_until=0 WHERE workspace_id=? AND lease=?`,
          args: [
            (scheduled ? Math.floor(now / day) * day : now) +
              (report.channel && !report.through && !report.reconnectRequired
                ? 1
                : 7) *
                day,
            ws,
            lease,
          ],
        },
        {
          sql: `DELETE FROM creator_reports WHERE workspace_id=? AND created NOT IN (SELECT created FROM creator_reports WHERE workspace_id=?
              ORDER BY (created=? ) DESC, (json_extract(body,'$.through') IS NOT NULL) DESC, created DESC LIMIT 4)`,
          args: [ws, ws, now],
        },
      ],
      'write',
    );
    return write!.rowsAffected === 1;
  } finally {
    await db().execute({
      sql: 'UPDATE creator_schedule SET lease=NULL,lease_until=0 WHERE workspace_id=? AND lease=?',
      args: [ws, lease],
    });
  }
}

export async function recordHistory(ws: string, id: string) {
  const result = await db().execute({
    sql: 'SELECT revision,updated,body FROM creator_versions WHERE workspace_id=? AND id=? ORDER BY revision DESC LIMIT 10',
    args: [ws, id],
  });
  return result.rows.map((r) => ({
    revision: Number(r.revision),
    updated: Number(r.updated),
    record: JSON.parse(String(r.body)) as ProductionRecord,
  }));
}
