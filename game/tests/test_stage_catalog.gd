extends SceneTree
const CATALOG := preload("res://scripts/stage_catalog.gd")
const CODEC := preload("res://addons/pickup_core/bridge/stage_json_codec.gd")
var _failures := PackedStringArray()

func _init() -> void:
	_test_bundle_loading()
	_test_rejections_preserve_catalog()
	_finish()

func _test_bundle_loading() -> void:
	_expect(CATALOG.reload_catalog()["is_valid"], "Exported game bundle loads")
	var source: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(CATALOG.CATALOG_PATH))
	var ids := PackedStringArray()
	for raw: Dictionary in source["stages"]:
		ids.append(raw["id"])
		var loaded := CATALOG.get_stage(raw["id"])
		_expect(loaded == CODEC.decode_stage(raw)["stage"], "Every runtime coordinate matches the exported map")
		loaded["arrows"].clear()
		_expect(not CATALOG.get_stage(raw["id"])["arrows"].is_empty(), "Play cannot mutate catalog originals")
	_expect(CATALOG.get_stage_ids() == ids, "Bundle order owns stage progression")
	_expect(CATALOG.get_stage("MISSING").is_empty(), "Missing stage is not generated")

func _test_rejections_preserve_catalog() -> void:
	var original := CATALOG.get_stage_ids()
	var valid: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(CATALOG.CATALOG_PATH))
	var duplicate := valid.duplicate(true)
	duplicate["stages"].append(duplicate["stages"][0])
	var empty_arrow := valid.duplicate(true)
	empty_arrow["stages"][0]["arrows"] = []
	var coordinate := valid.duplicate(true)
	coordinate["stages"][0]["arrows"][0]["head_cell"] = [1.5, 2]
	for bad: Variant in [{"schema_version": 2, "stages": valid["stages"]}, {"schema_version": 1, "stages": []}, duplicate, empty_arrow, coordinate]:
		var file := FileAccess.open("user://invalid-stages.json", FileAccess.WRITE)
		file.store_string(JSON.stringify(bad))
		file.close()
		_expect(not CATALOG.reload_catalog("user://invalid-stages.json")["is_valid"], "Invalid bundles are rejected")
		_expect(CATALOG.get_stage_ids() == original, "Failed reload preserves previous bundle")
	var file := FileAccess.open("user://invalid-stages.json", FileAccess.WRITE)
	file.store_string("{broken")
	file.close()
	_expect(not CATALOG.reload_catalog("user://invalid-stages.json")["is_valid"], "Malformed JSON rejected")
	_expect(not CATALOG.reload_catalog("user://missing-stages.json")["is_valid"], "Missing file rejected")
	_expect(CATALOG.reload_catalog()["is_valid"], "Catalog recovers after a failed reload")

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures.append(message)

func _finish() -> void:
	if _failures.is_empty():
		print("Stage catalog tests passed")
		quit(0)
	else:
		for failure: String in _failures:
			push_error(failure)
		quit(1)
