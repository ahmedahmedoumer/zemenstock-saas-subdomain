import { describe, expect, it, vi } from "vitest";
import { droppedWith } from "@/lib/offline/conflicts";
import { backoffMs, readyOperations } from "@/lib/offline/queue";
import type { SyncQueueItem } from "@/lib/offline/types";

vi.mock("@/lib/offline/context", () => ({}));
vi.mock("@/lib/offline/engine", () => ({}));

const operation = (id: string, change: Partial<SyncQueueItem>): SyncQueueItem => ({
  id,
  entityType: "sale",
  entityId: id,
  operationType: "create",
  status: "pending",
  dependsOn: [],
  documentId: null,
  userId: null,
  retryCount: 0,
  nextAttemptAt: null,
  ...change,
});
const ready = (items: SyncQueueItem[], userId: string | null = "me", limit = 50) =>
  readyOperations(items, { userId, now: "2026-01-01T10:00:00.000Z", limit }).map((item) => item.id);

describe("what can be sent", () => {
  it("sends changes to one record one at a time, in order", () => {
    const items = [
      operation("new", { entityId: "sale" }),
      operation("edit", { entityId: "sale", operationType: "update" }),
      operation("pay", { entityType: "payment", entityId: "payment", documentId: "sale" }),
      operation("other", {}),
    ];
    expect(ready(items)).toEqual(["new", "other"]);
    expect(ready(items.slice(1))).toEqual(["edit", "other"]);
    expect(ready(items.slice(2))).toEqual(["pay", "other"]);
  });

  it("deletes a sale only after its payments were sent", () => {
    const items = [
      operation("pay", { entityType: "payment", entityId: "payment", documentId: "sale" }),
      operation("delete", { entityId: "sale", operationType: "delete" }),
    ];
    expect(ready(items)).toEqual(["pay"]);
  });

  it("holds what needs a refused new record, and lets a refused price change pass", () => {
    const sale = operation("sale", { dependsOn: ["product"] });
    const product = { entityType: "product", entityId: "product", status: "conflict" } as const;
    expect(ready([operation("p", product), sale])).toEqual([]);
    expect(ready([operation("p", { ...product, operationType: "update" }), sale])).toEqual(["sale"]);
  });

  it("lets a purchase that has to wait arrive before the sale of its goods", () => {
    const items = [
      operation("supplier", { entityType: "person" }),
      operation("purchase", { entityType: "purchase", dependsOn: ["supplier", "soap"] }),
      operation("sale", { dependsOn: ["soap"] }),
    ];
    expect(ready(items)).toEqual(["supplier"]);
    expect(ready(items.slice(1))).toEqual(["purchase", "sale"]);
  });

  it("waits for the next try, and keeps another person's changes for them", () => {
    const items = [
      operation("later", { status: "failed", nextAttemptAt: "2026-01-01T10:05:00.000Z" }),
      operation("due", { status: "failed", nextAttemptAt: "2026-01-01T09:59:00.000Z" }),
      operation("theirs", { userId: "someone" }),
      operation("mine", { userId: "me" }),
    ];
    expect(ready(items)).toEqual(["due", "mine"]);
    expect(ready(items, "someone")).toEqual(["due", "theirs"]);
  });

  it("is not held up by a long line of changes that cannot go yet", () => {
    const stuck = Array.from({ length: 200 }, (_, index) => operation(`stuck-${index}`, { dependsOn: ["missing"] }));
    const items = [operation("missing", { entityType: "person", status: "conflict" }), ...stuck, operation("free", {})];
    expect(ready(items, "me", 5)).toEqual(["free"]);
  });

  it("waits longer after each failure, up to five minutes", () => {
    expect([0, 1, 2, 3].map(backoffMs)).toEqual([500, 1000, 2000, 4000]);
    expect(backoffMs(50)).toBe(300_000);
  });
});

describe("dropping a change", () => {
  const items = [
    operation("person", { entityType: "person" }),
    operation("sale", { dependsOn: ["person"] }),
    operation("payment", { entityType: "payment", documentId: "sale" }),
    operation("rename", { entityType: "person", entityId: "known", operationType: "update" }),
    operation("other", { dependsOn: ["known"] }),
  ];
  it("takes along everything that needs the record it would have created", () => {
    expect(droppedWith(items, "person").map((item) => item.id)).toEqual(["person", "sale", "payment"]);
  });
  it("leaves the rest when it was only an edit", () => {
    expect(droppedWith(items, "rename").map((item) => item.id)).toEqual(["rename"]);
  });
});
