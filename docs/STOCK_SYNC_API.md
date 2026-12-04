# Stock sync API

For billing-software vendors and anyone building a sync agent for a shop that sells on Angadi.

Shops that just need stock sent from their billing computer can use the ready-made Windows agent instead of writing code: see [SYNC_AGENT.md](SYNC_AGENT.md).

Use this API to send a shop's stock levels from its billing software to its online shop. Each call **sets** the stock to the counts you send. If you send the same counts twice, nothing changes the second time.

## 1. Get a key

The shop owner creates a key in **Admin → Stock sync → Sync agents and integrations → Create key**.

- The key looks like `angsync_` followed by 43 characters, and it is shown **once**. Store it like a password.
- A key belongs to one shop, and it can only update that shop's stock. It cannot read orders, customers or payments.
- The owner can revoke a key at any time. After that, every call with it returns `401`.

## 2. Send stock

```
POST https://<project>.supabase.co/functions/v1/stock-sync
X-Sync-Key: angsync_…
Content-Type: application/json

{
  "countedAt": "2026-12-06T09:30:00+05:30",
  "items": [
    { "code": "TD01", "quantity": 12.5, "unit": "kg" },
    { "code": "8901234567890", "quantity": 40 },
    { "code": "OIL-GN", "quantity": 18, "unit": "l" }
  ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `items` | yes | 1–5000 rows. The body must be under 1 MB. |
| `items[].code` | yes | The item's code: its **item code** in the billing software, its **barcode** or its **SKU**. Not case-sensitive, at most 64 characters. |
| `items[].quantity` | yes | The stock in hand, as a number. Negative stock counts as 0. |
| `items[].unit` | no | `pcs`, `kg`, `g`, `l` or `ml`. If you leave it out, packed items count in pieces and loose items use the shop's setting (normally kg or litres). |
| `countedAt` | no | When the stock was counted, in ISO 8601, at most 7 days ago. Send it whenever you can (see §4). |
| `looseUnit` | no | `kg` or `g`. Overrides the shop's setting for loose rows that have no `unit`. |
| `subtractOnline` | no | `true` or `false`. Overrides the shop's setting (see §4). |
| `dryRun` | no | `true` returns what would change without writing anything. |

If the same code appears on several rows, they are added together, because many billing reports list each batch separately. Codes that don't match anything are reported back; they are never created.

### Response `200`

```json
{
  "result": {
    "runId": "…",
    "summary": { "rows": 3, "matched": 2, "changed": 2, "problems": 1 },
    "items": [
      { "productId": "…", "variantId": null, "name": { "en": "Toor dal (loose)" }, "sku": null,
        "unit": "g", "codes": ["TD01"], "current": 10000, "counted": 12500, "onlineSince": 500, "next": 12000 }
    ],
    "problems": [ { "code": "OIL-GN", "problem": "NOT_FOUND" } ]
  }
}
```

`unit` is `piece`, `g` or `ml`. For loose items, `current`, `counted` and `next` are in grams or ml.

| Problem | Meaning |
|---|---|
| `NOT_FOUND` | No product has this code. The shop should add it to the product as its billing code, SKU or barcode. |
| `AMBIGUOUS` | The code matches more than one product. |
| `MULTI_VARIANT` | The code is a product's billing code, but that product has several sizes or colours. Send each variant's SKU or barcode instead. |
| `BAD_UNIT` | Wrong unit for the item, such as `kg` for a product counted in pieces, or `l` for one sold by weight. |
| `NOT_WHOLE` | A fraction sent for an item counted in pieces. |
| `BAD_QUANTITY` | The quantity is missing or not a number. |

### Errors

| Status | `error` | What to do |
|---|---|---|
| 400 | `INVALID_INPUT` (+ `issues`) | Fix the body. `issues` lists the fields that are wrong. |
| 401 | `UNAUTHORIZED` | The key is wrong or revoked. Ask the owner for a new one. |
| 413 | `TOO_LARGE` | Split the items over several calls. |
| 429 | `RATE_LIMITED` | Up to 30 calls per key every 10 minutes. Wait and retry. |
| 500 | `SYNC_FAILED` | Retry later with backoff. |

## 3. How often

Every 5–15 minutes, send the full stock list, or only the items whose stock changed since the last call. An offline agent should keep its last list and send it when the connection comes back. Old counts are fine, as long as `countedAt` says when they were taken.

## 4. Online orders and `countedAt`

Online orders reduce the shop's online stock as soon as they are placed. A count from the billing software doesn't include online orders placed after it was taken. So, if the shop's setting **"Take off online orders placed after the count"** is on (the default), the site takes those orders off: **new stock = counted − online orders after `countedAt`**.

The owner should turn this setting off if the shop enters online orders in its billing software too, because otherwise those orders are taken off twice. Without `countedAt`, nothing is taken off.

## 5. Loose items

A loose item, like rice or dal sold by weight, has **one stock** in grams or ml. The website sells it in packs (for example 500 g and 1 kg), and every pack draws from that one stock. Send the loose item's total, such as `"quantity": 12.5, "unit": "kg"`. Its code can be the product's billing code or any of its packs' SKUs or barcodes.

The shop can also hold back a buffer for loose items: the website stops selling that amount early, because loose stock is never exact.
