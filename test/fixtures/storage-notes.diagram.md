---
type: diagram
description: Doc-mode fixture - prose, a data table, a list, and diagrams interleaved.
render: doc
---

# Storage notes

This intro paragraph belongs to the first section. It mentions `sky-stored` and **one daemon per host**.

| Tier | Latency | Owner |
|---|---|---|
| RAM buffer | ~us | daemon |
| NVMe cache | <1 ms | daemon |
| S3 | ~500 ms | Hetzner |

```okf-d
section: 1 - The write path
id: write

row:
  guest[green]: Guest | writes + fsync
  wal[amber]: WAL | fdatasync on FLUSH

edges:
  guest -> wal : append
```

Between-sections prose lands on the NEXT section. Two rules:

- replay is idempotent
- the serve loop never blocks

```okf-d
section: 2 - Recovery
id: recovery

row:
  crash[red]: Crash | daemon dies
  replay[teal]: Replay | WAL streams back

edges:
  crash -> replay : restart
```

Trailing prose after the last section becomes the outro. It supports *italics* too.

> Replay is idempotent - crash at any point and stream again.

1. adopt volumes
2. stream WAL
   - entry at a time
   - RAM bounded
3. attach

---

Closing line after a rule.
