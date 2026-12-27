# Backup and restore

Local development stores MongoDB data in `data/mongo` and uploaded files in `STORAGE_DIR` (default `uploads`). `mongodump` is not installed on this machine, so the project uses a Node backup that writes Extended JSON.

## Create a backup

Keep the local replica set running, then:

```bash
npm run backup
```

This writes `backups/<timestamp>/` with:

- `manifest.json` — collection counts and SHA-256 checksums
- `collections/*.json` — every non-system collection
- `uploads/` — a copy of the storage directory when it exists

`backups/` is gitignored.

## Restore

Restore refuses to overwrite a non-empty database unless `--replace` is passed.

Restore into a **check** database first:

```bash
$env:MONGO_URI = "mongodb://127.0.0.1:27017/retail_shop_restore_check?replicaSet=rs0"
node scripts/restore.mjs --from backups/<timestamp> --replace
```

Confirm collection counts, then drop the check database. Do not restore over the live `retail_shop` database unless you intend to replace current data.

To replace the live local database:

```bash
node scripts/restore.mjs --from backups/<timestamp> --replace
```

Stop the API before a live restore so the app is not writing during the reload.

## What this does not cover

- Off-site or encrypted production backups
- Point-in-time recovery
- A chosen retention period
- Managed MongoDB Atlas backup

Those remain operator decisions after a host is chosen. See [operations.md](operations.md) and [release-readiness.md](release-readiness.md).
