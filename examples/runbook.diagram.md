---
type: diagram
description: Example doc-mode source - an on-call runbook where prose, tables and diagrams live in one page.
render: doc
---

# Orders platform - on-call runbook

Doc mode renders a **flowing page**: ordinary markdown, with routed diagrams
dropped in wherever a picture explains it faster than a paragraph. One source
file, one generated page.

| Signal | Budget | Page? |
|---|---|---|
| `orders_api_p99` | < 400 ms | yes, sustained 10 min |
| `queue_lag_seconds` | < 60 s | yes, sustained 5 min |
| `payment_failure_rate` | < 2 % | business hours only |

### Triage order

1. Check the queue first - almost every incident here is lag, not errors.
2. If lag is flat but p99 is up, suspect the database.
3. Only then look at the API pods.

```bash
kubectl -n orders get pods
kubectl -n orders logs deploy/fulfilment --since=15m | grep -i retry
```

```okf-d
section: Where the time goes
nav: Latency

row:
  edge[purple]:  Edge      | TLS + routing
  api[teal]:     Orders API | validate, price
  db[amber]:     PostgreSQL | 1 write, 2 reads
  cache[green]:  Redis      | idempotency keys

edges:
  edge -purple-> api : ~8 ms
  api -teal-> db : ~40 ms
  api -green-> cache : ~2 ms
```

> If the queue is lagging and the worker is healthy, it is almost always a
> poison message. Drain to the DLQ before scaling anything up.

Everything above is plain markdown - headings, tables, lists, code fences,
blockquotes, links - and the diagram is just another block in the flow.
