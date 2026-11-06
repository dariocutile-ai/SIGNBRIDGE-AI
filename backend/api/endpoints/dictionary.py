"""Glosario de señas entrenadas."""

from fastapi import APIRouter
from fastapi import Depends
from backend.core.runtime import (
    get_dataset_feature_count,
    get_dataset_summary,
    get_dictionary_items,
    require_operator_token,
)

router = APIRouter()


@router.get("/api/dictionary")
def dictionary(_: str = Depends(require_operator_token)):
    return {
        "items": get_dictionary_items(),
        "dataset": {
            **get_dataset_summary(),
            "dataset_features": get_dataset_feature_count(),
        },
    }


@router.get("/dictionary/labels")
@router.get("/api/dictionary/labels")
def dictionary_labels(_: str = Depends(require_operator_token)):
    summary = get_dataset_summary()
    distribution = summary.get("dataset_label_distribution") or {}
    return {"labels": sorted(distribution.keys())}
