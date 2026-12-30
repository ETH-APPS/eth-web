-- Keep auth writes available while building the cleanup keyset index.
CREATE INDEX CONCURRENTLY "RefreshSession_expiresAt_id_idx" ON "RefreshSession"("expiresAt", "id");