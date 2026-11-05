extends "../bridge/cli_runner.gd"

const PROFILE_ENGINE := preload("placement_engine.gd")
const PROFILE_CODEC := preload("../bridge/stage_json_codec.gd")
const PROFILE_REQUEST := preload("../bridge/core_request.gd")

func _read_request(input_path: String) -> Dictionary:
	var input := FileAccess.open(input_path, FileAccess.READ)
	if input == null:
		return PROFILE_REQUEST.failure("", "input_io_error", "Could not read request", 1)
	var request: Variant = JSON.parse_string(input.get_as_text())
	input.close()
	if not (request is Dictionary) or request.get("operation") != "profile_placement":
		return super._read_request(input_path)
	var request_id: String = str(request.get("request_id", ""))
	if request_id.is_empty() or request.get("protocol_version") != 1 or not (request.get("recipe") is Dictionary):
		return PROFILE_REQUEST.failure(request_id, "invalid_request", "Invalid profile request", 2)
	var decoded: Dictionary = PROFILE_CODEC.decode_stage(request.get("stage", {}))
	if not decoded["errors"].is_empty():
		return PROFILE_REQUEST.failure(request_id, "invalid_stage", str(decoded["errors"]), 2)
	var result: Dictionary = PROFILE_ENGINE.generate(decoded["stage"], request["recipe"], int(request.get("seed", 0)))
	var response := {"protocol_version": 1, "request_id": request_id, "ok": true, "validation": {"valid": result.get("error", "").is_empty(), "errors": [] if result.get("error", "").is_empty() else [result["error"]]}, "placement": result}
	return {"exit_code": 0, "response": PROFILE_CODEC.to_json_value(response)}
