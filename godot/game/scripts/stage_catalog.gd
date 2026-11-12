class_name StageCatalog
extends RefCounted

const CODEC := preload("res://addons/pickup_core/bridge/stage_json_codec.gd")
const VALIDATOR := preload("res://addons/pickup_core/stage_validator.gd")
const GRID_SIZE := Vector2i(9, 9)
const CATALOG_PATH := "res://data/stages.json"
const MAX_BUNDLE_BYTES := 32 * 1024 * 1024
const MAX_STAGES := 500

static var _stages: Dictionary = {}
static var _stage_ids := PackedStringArray()
static var _loaded := false
static var _error := ""


static func reload_catalog(catalog_path: String = CATALOG_PATH) -> Dictionary:
	var file := FileAccess.open(catalog_path, FileAccess.READ)
	if file == null:
		return _failure("맵 파일을 열 수 없습니다: %s" % catalog_path)
	if file.get_length() > MAX_BUNDLE_BYTES:
		return _failure("맵 파일은 32MB 이하여야 합니다.")
	var json := JSON.new()
	if json.parse(file.get_as_text()) != OK:
		return _failure("맵 JSON 형식 오류: %s" % json.get_error_message())
	var value: Variant = json.data
	if not (value is Dictionary) or value.get("schema_version") != 1:
		return _failure("지원하지 않는 맵 파일 버전입니다.")
	var stages: Variant = value.get("stages")
	if not (stages is Array) or stages.is_empty() or stages.size() > MAX_STAGES:
		return _failure("스테이지는 1~500개여야 합니다.")
	var next_stages: Dictionary = {}
	var next_ids := PackedStringArray()
	for raw: Variant in stages:
		var decoded := CODEC.decode_stage(raw)
		if not decoded["errors"].is_empty():
			return _failure("맵 좌표 변환 실패: %s" % ", ".join(decoded["errors"]))
		var stage: Dictionary = decoded["stage"]
		var validation := validate_stage(stage)
		if not validation["is_valid"]:
			return _failure("%s: %s" % [stage.get("id", "?"), ", ".join(validation["errors"])])
		if next_stages.has(stage["id"]):
			return _failure("중복 스테이지: %s" % stage["id"])
		next_stages[stage["id"]] = stage
		next_ids.append(stage["id"])
	_stages = next_stages
	_stage_ids = next_ids
	_loaded = true
	_error = ""
	return {"is_valid": true, "error": "", "stage_count": _stage_ids.size()}


static func _failure(message: String) -> Dictionary:
	_loaded = true
	_error = message
	return {"is_valid": false, "error": message}


static func _ensure_loaded() -> void:
	if not _loaded:
		reload_catalog()


static func get_error() -> String:
	_ensure_loaded()
	return _error


static func get_stage_ids() -> PackedStringArray:
	_ensure_loaded()
	return _stage_ids.duplicate()


static func get_stage(stage_id: String) -> Dictionary:
	_ensure_loaded()
	return _stages.get(stage_id, {}).duplicate(true)


static func get_stage_summary(stage_id: String) -> Dictionary:
	_ensure_loaded()
	if not _stages.has(stage_id):
		return {}
	return {"id": stage_id, "grid_size": _stages[stage_id]["grid_size"]}


static func validate_stage(stage_definition: Dictionary) -> Dictionary:
	return VALIDATOR.validate_stage(stage_definition)
