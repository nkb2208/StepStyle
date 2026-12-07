"""Small helpers shared by the routers."""

from __future__ import annotations

from decimal import Decimal

from systemconfig.errors import failure


def money(value: Decimal | int | float | None) -> int | None:
    """`DECIMAL(15,0)` columns are whole units — expose them as integers."""
    if value is None:
        return None
    return int(value)


__all__ = ["failure", "money"]
