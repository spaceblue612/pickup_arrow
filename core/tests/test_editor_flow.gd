extends SceneTree

const PLACEMENT := preload("../scripts/editor_placement.gd")
const CODEC := preload("../scripts/bridge/stage_json_codec.gd")
const REQUEST := preload("../scripts/bridge/core_request.gd")
var _failures: int = 0


func _init() -> void:
	_test_strength_and_phases()
	_test_scopes_and_preservation()
	_test_length_rules()
	_test_bridge_and_invalid_values()
	quit(0 if _failures == 0 else 1)


func _board() -> Dictionary:
	return {"id": "STAGE-FLOW", "grid_size": Vector2i(24, 18), "blocked_cells": [], "arrows": []}


func _cells(left: int = 1, right: int = 24) -> Array:
	var cells: Array = []
	for y: int in range(1, 19):
		for x: int in range(left, right + 1):
			cells.append(Vector2i(x, y))
	return cells


# Observable output: same complete bent body, nearby and translated sideways.
func _similar_ratio(arrows: Array) -> float:
	var matched := 0
	for arrow: Dictionary in arrows:
		var shape: Array = arrow["cells"]
		var step: Vector2i = shape[1] - shape[0]
		var bent := false
		for i: int in range(2, shape.size()):
			if shape[i] - shape[i - 1] != step:
				bent = true
		if not bent:
			continue
		for other: Dictionary in arrows:
			if other["id"] == arrow["id"] or other["cells"].size() != shape.size() or other["direction"] != arrow["direction"]:
				continue
			var offset: Vector2i = other["cells"][0] - shape[0]
			if (offset.x * step.x + offset.y * step.y) != 0 or offset.length_squared() > 16:
				continue
			var same := true
			for i: int in shape.size():
				if shape[i] + offset != other["cells"][i]:
					same = false
					break
			if same:
				matched += 1
				break
	return float(matched) / maxi(1, arrows.size())


func _test_strength_and_phases() -> void:
	for filler_only: bool in [false, true]:
		var ratios := {0: 0.0, 50: 0.0, 100: 0.0}
		for seed_value: int in [42, 135, 246, 357, 468]:
			var settings := {"bends": 65}
			var legacy := PLACEMENT.generate(_board(), _cells(), 0 if filler_only else 50, 50 if filler_only else 0, 5, 8, seed_value, settings)
			for strength: int in [0, 50, 100]:
				settings["flowSimilarity"] = strength
				var result := PLACEMENT.generate(_board(), _cells(), 0 if filler_only else 50, 50 if filler_only else 0, 5, 8, seed_value, settings)
				_expect(result["error"] == "", "flow generation succeeds")
				_expect(result["final"]["solvable"], "flow generation remains solvable")
				_expect(result["final"]["occupied_tiles"] >= 180, "flow preserves useful coverage")
				ratios[strength] += _similar_ratio(result["stage"]["arrows"]) / 5.0
				if strength == 0:
					_expect(result["stage"] == legacy["stage"], "zero preserves existing seeded generation")
				if seed_value == 42 and strength == 100:
					var again := PLACEMENT.generate(_board(), _cells(), 0 if filler_only else 50, 50 if filler_only else 0, 5, 8, seed_value, settings)
					_expect(result["stage"] == again["stage"], "flow reproduces with same seed")
		print("Flow phase %s: nearby matching bent bodies %s" % ["filler" if filler_only else "primary", ratios])
		_expect(ratios[100] > ratios[0] + 0.25, "high strength creates more matching bent flows")
		_expect(ratios[50] > ratios[0] and ratios[100] > ratios[50], "strength changes output across seeds")


func _test_scopes_and_preservation() -> void:
	var stage := _board()
	stage["blocked_cells"] = [Vector2i(1, 1), Vector2i(13, 1)]
	stage["arrows"] = [{"id": "kept", "head_cell": Vector2i(24, 1), "cells": [Vector2i(24, 1), Vector2i(23, 1)], "direction": "RIGHT"}]
	var original: Dictionary = stage.duplicate(true)
	var scopes: Array = []
	for left: int in [1, 13]:
		var raw: Array = []
		for cell: Vector2i in _cells(left, left + 11):
			raw.append([cell.x, cell.y])
		var values := {"stage1": 35, "fill": 35}
		if left == 13:
			values["flowSimilarity"] = 0
		scopes.append({"cells": raw, "values": values})
	var settings := {"flowSimilarity": 100, "scopes": scopes}
	var result := PLACEMENT.generate(stage, _cells(), 35, 35, 5, 8, 42, settings)
	_expect(result["error"] == "", "regional settings generate")
	_expect(stage == original and result["stage"]["arrows"][0] == original["arrows"][0], "existing board is preserved")
	var inherited: Dictionary = settings.duplicate(true)
	inherited["scopes"][0]["values"]["flowSimilarity"] = 100
	var explicit := PLACEMENT.generate(stage, _cells(), 35, 35, 5, 8, 42, inherited)
	_expect(result["stage"] == explicit["stage"], "unset region inherits whole-board flow")
	var random_settings: Dictionary = settings.duplicate(true)
	random_settings["scopes"][0]["values"]["flowSimilarity"] = 0
	var random_result := PLACEMENT.generate(stage, _cells(), 35, 35, 5, 8, 42, random_settings)
	_expect(random_result["stage"] != result["stage"], "region override changes actual placement")
	for arrow: Dictionary in result["stage"]["arrows"]:
		var left_side: bool = arrow["head_cell"].x <= 12
		for cell: Vector2i in arrow["cells"]:
			_expect((cell.x <= 12) == left_side, "whole shape stays inside its region")
	var selected := PLACEMENT.generate(stage, _cells(1, 12), 35, 35, 5, 8, 42, {"flowSimilarity": 100})
	_expect(selected["error"] == "", "selected-region generation succeeds")
	for arrow: Dictionary in selected["stage"]["arrows"].slice(1):
		for cell: Vector2i in arrow["cells"]:
			_expect(cell.x <= 12, "selected region contains all new cells")


func _test_length_rules() -> void:
	var result := PLACEMENT.generate(_board(), _cells(), 40, 0, 5, 8, 42, {"flowSimilarity": 100, "rules": [{"length": 10, "amount": 3, "unit": "count"}]})
	_expect(result["error"] == "", "flow with length rules succeeds")
	var count := 0
	for arrow: Dictionary in result["stage"]["arrows"]:
		if arrow["cells"].size() == 10:
			count += 1
	_expect(count == 3, "flow keeps prescribed counts and lengths")


func _test_bridge_and_invalid_values() -> void:
	var raw: Array = []
	for cell: Vector2i in _cells():
		raw.append([cell.x, cell.y])
	var request := {"protocol_version": 1, "request_id": "flow", "operation": "editor_placement", "stage_contract": "authoring_v1", "stage": {"id": "STAGE-FLOW", "grid_size": [24, 18], "blocked_cells": [], "arrows": []}, "placement": {"cells": raw, "stage1": 40, "fill": 0, "min_length": 5, "max_length": 8, "seed": 42, "settings": {"flowSimilarity": 100}}}
	var response := REQUEST.handle_request(request)
	_expect(response["exit_code"] == 0 and response["response"]["placement"]["error"] == "", "UI bridge accepts flow strength")
	var generated: Dictionary = CODEC.decode_stage(response["response"]["placement"]["stage"])["stage"]
	_expect(_similar_ratio(generated["arrows"]) > 0.3, "flow affects actual bridge output")
	for invalid: Variant in [-1, 101, "100", null, INF, NAN]:
		_expect(not PLACEMENT.generate(_board(), _cells(), 40, 0, 5, 8, 42, {"flowSimilarity": invalid})["error"].is_empty(), "invalid flow is rejected")
	_expect(not PLACEMENT.generate(_board(), _cells(), 40, 0, 5, 8, 42, {"scopes": [{"values": {"flowSimilarity": 101}}]})["error"].is_empty(), "invalid regional flow is rejected")


func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures += 1
		printerr("FAIL: " + message)
