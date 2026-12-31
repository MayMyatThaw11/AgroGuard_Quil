from __future__ import annotations

from typing import Any

from . import haul, market
from .store import RecordTransaction, now_iso

ENTRY = "settlement_entry"
KINDS = ("payment", "credit", "reversal")
MAX_MMK = 10**12


def _party(tx: RecordTransaction, actor: str, offer_id: str) -> tuple[dict[str, Any], str]:
    offer = tx.get(market.OFFER, offer_id)
    if not offer:
        raise KeyError("unknown offer")
    if actor == offer["buyer"]:
        return offer, "buyer"
    if market.may_sell(tx, actor, tx.get(market.LISTING, offer["listing_id"])):
        return offer, "farmer"
    raise PermissionError("only the farmer and the buyer on this offer can see its payments")


def _entries(tx: RecordTransaction, offer_id: str) -> list[dict[str, Any]]:
    rows = [e for e in tx.items(ENTRY) if e["offer_id"] == offer_id]
    return sorted(rows, key=lambda e: e["seq"])


def _statement(
    tx: RecordTransaction, offer: dict[str, Any], entries: list[dict[str, Any]]
) -> dict[str, Any]:
    lot = tx.get(market.LISTING, offer["listing_id"]) or {}
    order = tx.get(market.PREORDER, offer["preorder_id"]) or {}
    price = market.agreed_price(offer, lot, order)[0]
    undone = {e["reverses"] for e in entries if e["kind"] == "reversal"}
    standing = [e for e in entries if e["reference"] not in undone]

    def total(kind: str, status: str) -> int:
        return sum(e["mmk"] for e in standing if e["kind"] == kind and e["status"] == status)

    received, credit = total("payment", "confirmed"), total("credit", "confirmed")
    delivered = offer["status"] == "delivered"
    reason = (
        "no delivery receipt yet"
        if not delivered
        else "no price was agreed for this sale"
        if price is None
        else None
    )
    owed = None if reason or price is None else haul.accepted_kg(offer) * price
    left = None if owed is None else owed - credit - received
    return {
        "offer_id": offer["id"],
        "accepted_kg": haul.accepted_kg(offer) if delivered else None,
        "agreed_mmk_kg": price,
        "owed_mmk": owed,
        "credit_mmk": credit,
        "received_mmk": received,
        "reported_mmk": total("payment", "reported"),
        "outstanding_mmk": left,
        "reason": reason,
        "paid_marker": offer.get("paid_on"),
        "funds_verified": left is not None and left <= 0 and received > 0,
        "entries": entries,
    }


def statement(actor: str, offer_id: str) -> dict[str, Any]:
    with market._STORE.transaction(write=False) as tx:
        offer, _ = _party(tx, actor, offer_id)
        return _statement(tx, offer, _entries(tx, offer_id))


def _same_reference(a: str, b: str) -> bool:
    return "".join(a.split()).casefold() == "".join(b.split()).casefold()


def _amount(raw: Any) -> int:
    if isinstance(raw, bool) or not isinstance(raw, int) or not 0 < raw <= MAX_MMK:
        raise ValueError("mmk must be a whole amount above zero")
    return raw


def _reversed(
    entries: list[dict[str, Any]], reference: str, target: str, side: str
) -> dict[str, Any]:
    original = next((e for e in entries if _same_reference(e["reference"], target)), None)
    if original is None or original["kind"] == "reversal":
        raise ValueError("reverses must name an earlier payment or credit reference")
    if any(
        e.get("reverses") == original["reference"]
        and not _same_reference(e["reference"], reference)
        for e in entries
    ):
        raise market.AllocationConflict("that entry was already reversed")
    if side == "buyer" and original["status"] != "reported":
        raise PermissionError("only the farmer can reverse a confirmed entry")
    return original


def record(actor: str, offer_id: str, body: dict[str, Any]) -> dict[str, Any]:
    kind = body.get("kind", "payment")
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {', '.join(KINDS)}")
    reference = str(body.get("reference") or "").strip()
    if not reference or len(reference) > 80:
        raise ValueError("give the payment reference (up to 80 characters)")
    note = str(body.get("note") or "").strip()[:200] or None
    if kind != "payment" and not note:
        raise ValueError("give a reason for this credit or reversal")
    with market._STORE.transaction() as tx:
        offer, side = _party(tx, actor, offer_id)
        if offer["status"] != "delivered":
            raise ValueError("record money only after a delivery receipt")
        entries = _entries(tx, offer_id)
        if kind == "credit" and side != "farmer":
            raise PermissionError("only the farmer can give a credit")
        target = str(body.get("reverses") or "").strip() or None
        if kind == "reversal":
            original = _reversed(entries, reference, target or "", side)
            target, amount = original["reference"], original["mmk"]
        else:
            target, amount = None, _amount(body.get("mmk"))
        status = "confirmed" if side == "farmer" or kind == "reversal" else "reported"
        same = {"kind": kind, "mmk": amount, "reverses": target}
        old = next((e for e in entries if _same_reference(e["reference"], reference)), None)
        if old:
            if any(old[k] != v for k, v in same.items()):
                raise market.AllocationConflict(
                    "this reference is already recorded with other details"
                )
            if any(e.get("reverses") == old["reference"] for e in entries):
                raise market.AllocationConflict(
                    "this reference was reversed. Give the payment a new reference"
                )
            if old["status"] == "reported" and status == "confirmed":
                entry = {**old, "status": status, "confirmed_by": actor, "confirmed_at": now_iso()}
                tx.put(ENTRY, entry["id"], entry, market.URL)
        else:
            entry = {
                "id": f"{offer_id}|{reference}",
                "seq": len(entries) + 1,
                "offer_id": offer_id,
                "reference": reference,
                **same,
                "status": status,
                "note": note,
                "side": side,
                "by": actor,
                "at": now_iso(),
            }
            tx.put(ENTRY, entry["id"], entry, market.URL)
        return _statement(tx, offer, _entries(tx, offer_id))
