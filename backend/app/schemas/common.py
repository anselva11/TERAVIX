"""Common response envelopes and pagination schemas."""

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int


class MessageResponse(BaseModel):
    message: str


class ThresholdConfig(BaseModel):
    high_min: float = Field(default=0.60, ge=-1.0, le=1.0)
    moderate_min: float = Field(default=0.40, ge=-1.0, le=1.0)
    low_min: float = Field(default=0.20, ge=-1.0, le=1.0)
