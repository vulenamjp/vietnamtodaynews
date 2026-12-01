-- US-14 / AC-14.08: the audit log is append-only at the database layer.
-- SQLite has no per-user GRANTs, so the guarantee is enforced with triggers
-- that abort any UPDATE or DELETE, whichever connection issues it.
-- Production databases must additionally REVOKE UPDATE, DELETE on audit_log
-- from the application role.
CREATE TRIGGER `audit_log_no_update`
BEFORE UPDATE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: UPDATE is not permitted');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_log_no_delete`
BEFORE DELETE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: DELETE is not permitted');
END;
