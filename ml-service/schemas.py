from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, StringConstraints


RecordingId = Annotated[str, StringConstraints(pattern=r"^MOTOR-DC_[A-Za-z0-9_\-]+$")]


class FeaturePredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: dict[str, FiniteFloat]


class RecordingPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recording_id: RecordingId


class HardwareSignalRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    vibration_rms_g: Annotated[FiniteFloat, Field(ge=0)]
    vibration_p2p_g: Annotated[FiniteFloat, Field(ge=0)]


class ErrorResponse(BaseModel):
    status: str = "error"
    code: str
    message: str
