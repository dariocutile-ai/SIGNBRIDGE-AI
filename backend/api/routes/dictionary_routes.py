from fastapi import APIRouter, Request

router = APIRouter(prefix="/dictionary", tags=["dictionary"])


@router.get("")
def dictionary(request: Request):
    return {
        "items": request.app.state.get_dictionary_items(),
        "dataset": {
            **request.app.state.get_dataset_summary(),
            "dataset_features": request.app.state.get_dataset_feature_count(),
        },
    }


@router.get("/labels")
def dictionary_labels(request: Request):
    distribution = request.app.state.get_dataset_summary().get("dataset_label_distribution") or {}
    return {"labels": sorted(distribution.keys())}

