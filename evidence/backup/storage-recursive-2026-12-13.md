# Storage backup correction — 2026-12-13

The scheduled storage backup failed with HTTP 400 because the Storage list
API includes virtual folders. The previous flat list attempted to download a
folder as an object. The earlier database backup run succeeded separately.

The storage snapshot helper now walks nested folders and paginates each
prefix using a stable sort. It validates list responses, checks each object's
byte count, preserves valid zero-byte objects and compares the inventory
again before sending the existing backup to the existing remote. The
destination and configured bucket scope are unchanged.

Run `node --test scripts/backups/storage-snapshot.test.mjs` for regression tests.
A successful live workflow and remote object-count check are still necessary
to confirm the real backup; this does not constitute a restore drill.
