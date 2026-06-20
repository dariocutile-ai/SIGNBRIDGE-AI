from fastapi import APIRouter

from .ai_routes import router as ai_router
from .auth_routes import router as auth_router
from .dictionary_routes import router as dictionary_router
from .model_routes import router as model_router
from .prediction_routes import router as prediction_router
from .training_routes import router as training_router

router = APIRouter()
router.include_router(auth_router)
router.include_router(ai_router)
router.include_router(dictionary_router)
router.include_router(model_router)
router.include_router(prediction_router)
router.include_router(training_router)

