from fastapi import APIRouter, Depends, Request

from backend.security.auth import require_request_operator

router = APIRouter(prefix="/dictionary", tags=["dictionary"])


@router.get("")
def dictionary(request: Request, _: str = Depends(require_request_operator)):
    return {
        "items": request.app.state.get_dictionary_items(),
        "dataset": {
            **request.app.state.get_dataset_summary(),
            "dataset_features": request.app.state.get_dataset_feature_count(),
        },
    }


@router.get("/labels")
def dictionary_labels(request: Request, _: str = Depends(require_request_operator)):
    distribution = request.app.state.get_dataset_summary().get("dataset_label_distribution") or {}
    return {"labels": sorted(distribution.keys())}

