---
type: diagram
description: Example okf-d source - an order pipeline, its data model, and the delivery flow.
---

# Orders platform

<!-- okf-d:preview -->
![okf-d preview](orders.diagram.dark.png)

**[Open the interactive canvas](orders.diagram.html)** - pan, zoom, hover a box to
spotlight its arrows, switch theme. Regenerate both with `okf diagram --images`.
<!-- /okf-d:preview -->

How a customer order travels from the storefront to a shipped parcel, the tables behind it, and what happens when a payment fails.

```okf-d
section: 1 - Order pipeline
nav: 1-Pipeline

legend: purple=customer-facing, teal=service, amber=queue / storage, green=worker, red=failure path, flow=flow, fk=FK (child -> parent)

row:
  shop[purple]:    Storefront    | web + mobile checkout
  api[teal]:       Orders API    | :8080 · validates + prices
  queue[amber]:    order.created | at-least-once · 7d retention
  worker[green]:   Fulfilment    | idempotent by order id
cluster "Datastores" (primary eu-west-1 · replica eu-central-1) row:
  pg[teal]:        PostgreSQL    | orders · line_items · payments
  s3[amber]:       Object store  | invoices · label PDFs
note: Everything after the queue is retryable - the worker keys on order id, so a redelivery is a no-op.

edges:
  shop -purple-> api : POST /orders
  api -teal-> queue : publish
  queue -amber-> worker
  worker -teal-> pg @bt : write status
  worker -amber-> s3 @bt : store invoice
```

```okf-d
section: 2 - Data model
nav: 2-Data

rowT(90):
  table T_cust[blue]: Customer
    f_cust_id: id: uuid PK
    - email: citext unique
    - created_at: timestamptz
  table T_order[purple]: Order
    f_order_id: id: uuid PK
    f_order_cust: customer_id: uuid
    - status: enum(new, paid, shipped)
    - total_cents: integer
  col:
    table T_item[teal]: LineItem
      - id: uuid PK
      f_item_order: order_id: uuid
      - sku: text
    table T_pay[green]: Payment
      - id: uuid PK
      f_pay_order: order_id: uuid
      - provider_ref: text

edges:
  f_order_cust -.-> f_cust_id
  f_item_order -.-> f_order_id
  f_pay_order -.-> f_order_id
```

```okf-d
section: 3 - When a payment fails
nav: 3-Failure

row:
  charge[teal]:   Charge attempt | provider webhook
  retry[amber]:   Backoff queue  | 1m · 10m · 1h
  dunning[green]: Dunning email  | 3 attempts, then stop
  cancel[red]:    Auto-cancel    | release reserved stock

edges:
  charge -red-> retry : declined
  retry -amber-> charge : retry
  retry -green-> dunning @bt : still failing
  dunning -red-> cancel : no payment in 72h
```
