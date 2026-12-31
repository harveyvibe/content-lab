export const creatorStatements = [
  `CREATE TABLE IF NOT EXISTS creator_schedule (
    workspace_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0,
    due INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0,
    lease TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS creator_reports (
    workspace_id TEXT NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY(workspace_id, created)
  );`,
  `CREATE TABLE IF NOT EXISTS creator_records (
    workspace_id TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL,
    body TEXT NOT NULL, PRIMARY KEY(workspace_id,id)
  );`,
  `CREATE TABLE IF NOT EXISTS creator_versions (
    workspace_id TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL,body TEXT NOT NULL,
    PRIMARY KEY(workspace_id,id,revision)
  );`,
  `CREATE TRIGGER IF NOT EXISTS creator_on_edit AFTER UPDATE ON creator_records BEGIN
    INSERT INTO creator_versions(workspace_id,id,revision,updated,body)
      VALUES (OLD.workspace_id,OLD.id,OLD.revision,OLD.updated,OLD.body);
    DELETE FROM creator_versions WHERE workspace_id=OLD.workspace_id AND id=OLD.id AND revision<=OLD.revision-10;
  END;`,
  `CREATE TRIGGER IF NOT EXISTS creator_on_remove AFTER DELETE ON creator_records BEGIN
    DELETE FROM creator_versions WHERE workspace_id=OLD.workspace_id AND id=OLD.id;
  END;`,
  `CREATE TRIGGER IF NOT EXISTS creator_on_disconnect AFTER DELETE ON youtube_connections BEGIN
    DELETE FROM creator_reports WHERE workspace_id=OLD.workspace_id;
    DELETE FROM creator_schedule WHERE workspace_id=OLD.workspace_id;
  END;`,
  `CREATE TRIGGER IF NOT EXISTS creator_on_delete AFTER DELETE ON gateway_workspaces BEGIN
    DELETE FROM creator_records WHERE workspace_id=OLD.id;
    DELETE FROM creator_reports WHERE workspace_id=OLD.id;
    DELETE FROM creator_schedule WHERE workspace_id=OLD.id;
    DELETE FROM youtube_connections WHERE workspace_id=OLD.id;
  END;`,
];
