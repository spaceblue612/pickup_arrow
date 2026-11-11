extends SceneTree

const PLACEMENT := preload("../scripts/editor_placement.gd")
const GUIDE := preload("../scripts/near_flow_path.gd")
const REQUEST := preload("../scripts/bridge/core_request.gd")
var _failures: int = 0


func _init() -> void:
	_test_guided_corner()
	_test_zero_and_validation()
	_test_output_and_preservation()
	_test_bridge_and_regions()
	quit(0 if _failures == 0 else 1)


func _board() -> Dictionary:
	return {"id": "STAGE-NEAR", "grid_size": Vector2i(24, 18), "blocked_cells": [], "arrows": []}


func _cells() -> Array:
	var cells: Array = []
	for y: int in range(1, 19):
		for x: int in range(1, 25):
			cells.append(Vector2i(x, y))
	return cells


func _test_guided_corner() -> void:
	var path: Array = [Vector2i(6, 6), Vector2i(7, 6), Vector2i(8, 6), Vector2i(9, 6), Vector2i(9, 7), Vector2i(9, 8), Vector2i(9, 9)]
	var allowed: Dictionary = {}
	for cell: Vector2i in _cells():
		allowed[cell] = true
	var index: Dictionary = {}
	GUIDE.add_reference(index, path, allowed)
	var rng := RandomNumberGenerator.new()
	rng.seed = 42
	var first: Dictionary = GUIDE.guide_step(Vector2i(7, 7), [Vector2i(8, 7), Vector2i(7, 8)], index, {"cell": Vector2i(8, 6), "direction": 1}, rng)
	_expect(first["cell"] == Vector2i(8, 7), "new body follows the neighbouring straight")
	var corner: Dictionary = GUIDE.guide_step(Vector2i(8, 7), [Vector2i(8, 8), Vector2i(7, 7)], index, first["guide"], rng)
	_expect(corner["cell"] == Vector2i(8, 8), "new body turns alongside the neighbour corner")
	_expect(GUIDE.guide_step(Vector2i(20, 15), [Vector2i(21, 15)], index, {}, rng).is_empty(), "distant arrows do not influence a local step")
	_expect(GUIDE.choose_close([Vector2i(20, 15), Vector2i(8, 7)], index, rng) == Vector2i(8, 7), "proximity chooses the closer body cell")
	var scoped: Dictionary = {}
	GUIDE.add_reference(scoped, path, {Vector2i(8, 6): true})
	_expect(scoped.size() == 1, "guidance includes only reference cells inside scope")
	_expect(GUIDE.guide_step(Vector2i(8, 7), [Vector2i(9, 7)], scoped, {}, rng).is_empty(), "guidance does not follow a source outside its scope")


func _test_zero_and_validation() -> void:
	var original: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, {"mode": "logic"})
	var zero: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, {"mode": "logic", "proximity": 0, "flowFollow": 0})
	_expect(original["stage"] == zero["stage"], "zero controls preserve seeded generation")
	for field: String in ["proximity", "flowFollow"]:
		for invalid: Variant in [-1, 101, "80", NAN, INF]:
			_expect(not PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, {field: invalid})["error"].is_empty(), "invalid control is rejected")
		_expect(not PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, {"scopes": [{"values": {field: 101}}]})["error"].is_empty(), "invalid regional control is rejected")
	var fill: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 50, 5, 10, 42, {"mode": "fill", "proximity": 100, "flowFollow": 100})
	var plain_fill: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 50, 5, 10, 42, {"mode": "fill"})
	_expect(fill["stage"] == plain_fill["stage"], "simple fill ignores logic-only flow controls")


func _alignment(arrows: Array) -> float:
	var segments: Array = []
	for ai: int in arrows.size():
		var cells: Array = arrows[ai]["cells"]
		for i: int in range(1, cells.size()):
			segments.append({"arrow": ai, "mid": Vector2(cells[i] + cells[i - 1]) / 2.0, "horizontal": cells[i].y == cells[i - 1].y})
	var matched := 0
	for segment: Dictionary in segments:
		for other: Dictionary in segments:
			if segment["arrow"] == other["arrow"] or segment["horizontal"] != other["horizontal"]:
				continue
			var delta: Vector2 = segment["mid"] - other["mid"]
			var across: float = absf(delta.y if segment["horizontal"] else delta.x)
			var along: float = absf(delta.x if segment["horizontal"] else delta.y)
			if across >= 1.0 and across <= 2.0 and along <= 1.0:
				matched += 1
				break
	return float(matched) / maxi(1, segments.size())


func _test_output_and_preservation() -> void:
	var contacts := {0: 0.0, 100: 0.0}
	var alignment := {0: 0.0, 100: 0.0}
	for seed_value: int in [42, 135, 246, 357, 468]:
		for strength: int in [0, 100]:
			var settings := {"mode": "logic", "proximity": strength, "bends": 60}
			var result: Dictionary = PLACEMENT.generate(_board(), _cells(), 35, 0, 5, 10, seed_value, settings)
			_expect(result["error"].is_empty(), "proximity generation succeeds")
			_expect(result["primary_added"] >= 140 and result["final"]["solvable"], "proximity keeps useful coverage and solvability")
			contacts[strength] += float(result["final"]["contact_count"]) / result["final"]["occupied_tiles"] / 5.0
			settings["proximity"] = 70
			settings["flowFollow"] = strength
			result = PLACEMENT.generate(_board(), _cells(), 35, 0, 5, 10, seed_value, settings)
			_expect(result["error"].is_empty() and result["final"]["solvable"], "flow guidance is solvable")
			alignment[strength] += _alignment(result["stage"]["arrows"]) / 5.0
			if seed_value == 42 and strength == 100:
				var again: Dictionary = PLACEMENT.generate(_board(), _cells(), 35, 0, 5, 10, seed_value, settings)
				_expect(again["stage"] == result["stage"], "same controls and seed reproduce the output")
	print("Near-flow contacts ", contacts, "; alignment ", alignment)
	_expect(contacts[100] > contacts[0] + 0.08, "high proximity increases adjacency across seeds")
	_expect(alignment[100] > alignment[0] + 0.05, "high flow guidance increases neighbouring parallel paths")
	var stage := _board()
	stage["blocked_cells"] = [Vector2i(1, 1)]
	stage["arrows"] = [{"id": "kept", "head_cell": Vector2i(6, 6), "cells": [Vector2i(6, 6), Vector2i(7, 6), Vector2i(8, 6), Vector2i(9, 6), Vector2i(9, 7), Vector2i(9, 8)], "direction": "LEFT"}]
	var before: Dictionary = stage.duplicate(true)
	var added: Dictionary = PLACEMENT.generate(stage, _cells(), 25, 0, 5, 10, 77, {"mode": "logic", "proximity": 100, "flowFollow": 100})
	_expect(added["error"].is_empty() and stage == before, "earlier manual stage is immutable")
	_expect(added["stage"]["arrows"][0] == before["arrows"][0], "earlier arrow is preserved exactly")


func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures += 1
		printerr("FAIL: " + message)


func _test_bridge_and_regions() -> void:
	var raw: Array = []
	for cell: Vector2i in _cells():
		raw.append([cell.x, cell.y])
	var request := {"protocol_version": 1, "request_id": "near-flow", "operation": "editor_placement", "stage_contract": "authoring_v1", "stage": {"id": "STAGE-NEAR", "grid_size": [24, 18], "blocked_cells": [], "arrows": []}, "placement": {"cells": raw, "stage1": 30, "fill": 0, "min_length": 5, "max_length": 10, "seed": 42, "settings": {"mode": "logic", "proximity": 80, "flowFollow": 90}}}
	var response: Dictionary = REQUEST.handle_request(request)
	_expect(response["exit_code"] == 0 and response["response"]["placement"]["error"].is_empty(), "controls pass through the JSON request bridge")
	var scoped := {"mode": "logic", "proximity": 80, "flowFollow": 90, "scopes": [{"cells": raw, "values": {}, "rules": []}]}
	var inherited: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, scoped)
	scoped["scopes"][0]["values"] = {"proximity": 80, "flowFollow": 90}
	var explicit: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, scoped)
	_expect(inherited["stage"] == explicit["stage"], "regions inherit both controls unless overridden")
	scoped["scopes"][0]["values"] = {"proximity": 0, "flowFollow": 0}
	var disabled: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, scoped)
	var baseline: Dictionary = PLACEMENT.generate(_board(), _cells(), 30, 0, 5, 10, 42, {"mode": "logic"})
	_expect(disabled["stage"] == baseline["stage"], "explicit regional zero disables inherited controls")
