---
type: diagram
description: The okf-d DSL twin of example.diagram.json - must parse to the identical model.
---

# OKF Diagrams - example

A small showcase of every node kind: boxes with roles, a cluster inventory, a flow chain, an ER table with field-level arrows, instance boxes, and a ranked tree.

```okf-d
section: 1 - A request flow
id: flow
nav: 1-Flow

legend: purple=product surface, teal=service, amber=storage, flow=flow, fk=FK (child -> parent)

row:
  user[purple]: User | clicks a button
  api[teal]: API | :8080 - validates
  queue[amber]: Queue | at-least-once
  worker[teal]: Worker | idempotent consumer
cluster "Storage - an inventory cluster (no internal arrows)" (10.0.0.5 - pg 5432 / s3 9000) row:
  pg[green]: Postgres | rows of record
  s3[amber]: S3 | the bytes
note: The flow reads left to right; the worker writes to both stores.

edges:
  user -purple-> api : HTTPS
  api -teal-> queue : enqueue
  queue -amber-> worker
  worker -green-> pg @bt : UPSERT
  worker -amber-> s3 @bt : PUT
```

```okf-d
section: 2 - Data model (arrows = FK, field-level endpoints)
id: er
nav: 2-ER

rowT:
  table T_acc[blue]: Account
    f_acc_uid: uid: UUID PK
    - name: string
  table T_proj[red]: Project
    - uid: UUID PK
    f_proj_acc: accountUid: UUID
  col:
    inst i_acc[blue]: Account 1
    inst i_proj[red]: Project 7 | belongs to Account 1

edges:
  f_proj_acc -.-> f_acc_uid
  i_proj -.-> i_acc @tb
```

```okf-d
section: 3 - Ranked tree (all arrows point up)
id: tree
nav: 3-Tree

ranks:
  rankrow:
    root[gray]: Root
  rankrow:
    a[yellow]: Child A
    b[yellow]: Child B

edges:
  a -.-> root @tb
  b -.-> root @tb
```
