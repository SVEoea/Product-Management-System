from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    RootModel,
    StringConstraints,
    field_serializer,
    model_validator,
)
from typing_extensions import TypedDict

MAX_UNSIGNED_INT = 4_294_967_295
SKU = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Category = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Price = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]
Stock = Annotated[int, Field(strict=True, ge=0, le=MAX_UNSIGNED_INT)]


class ProductCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku: SKU
    name: Name
    category: Category
    price: Price
    stock: Stock


class ProductChanges(TypedDict, total=False):
    __pydantic_config__ = ConfigDict(extra="forbid")

    sku: SKU
    name: Name
    category: Category
    price: Price
    stock: Stock


class ProductPatch(RootModel[ProductChanges]):
    @model_validator(mode="after")
    def require_changes(self) -> "ProductPatch":
        if not self.root:
            raise ValueError("Provide at least one product field")
        return self


class Product(BaseModel):
    id: int
    sku: SKU
    name: Name
    category: Category
    price: Price
    stock: Stock
    created_at: datetime
    updated_at: datetime

    @field_serializer("price", when_used="json")
    def serialize_price(self, price: Decimal) -> str:
        return format(price, ".2f")

    @field_serializer("created_at", "updated_at", when_used="json")
    def serialize_timestamp(self, timestamp: datetime) -> datetime:
        # This connection reads MySQL DATETIME values stored in UTC.
        return timestamp.replace(tzinfo=UTC)


class ProductPage(BaseModel):
    items: list[Product]
    total: int
    page: int
    page_size: int


class ErrorResponse(BaseModel):
    detail: str
