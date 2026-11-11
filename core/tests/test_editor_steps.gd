extends SceneTree
const PLACEMENT := preload("../scripts/editor_placement.gd")
const METRICS := preload("../scripts/placement_metrics.gd")
var _failures := 0

func _init() -> void:
	_test_fixed_additions_and_fill()
	_test_regions()
	_test_previous_flow()
	_test_context_metrics()
	_test_unsolvable_and_shortage()
	quit(0 if _failures == 0 else 1)

func _board() -> Dictionary:
	return {"id": "STAGE-STEPS", "grid_size": Vector2i(12, 10), "blocked_cells": [], "arrows": []}

func _cells(left: int = 1, right: int = 12) -> Array:
	var cells: Array = []
	for y: int in range(1, 11):
		for x: int in range(left, right + 1):
			cells.append(Vector2i(x, y))
	return cells

func _test_fixed_additions_and_fill() -> void:
	var stage := _board()
	stage["blocked_cells"] = [Vector2i(1, 1), Vector2i(12, 10)]
	for iteration: int in 3:
		var before: Dictionary = stage.duplicate(true)
		var result := PLACEMENT.generate(stage, _cells(), 20, 100, 2, 2, 42 + iteration, {"mode": "logic", "flowSimilarity": 50})
		_expect(result["error"] == "", "repeated logic succeeds")
		_expect(result["primary_target"] == 24 and result["primary_added"] == 24, "20% uses all 118 usable cells every time")
		_expect(result["filler_added"] == 0, "logic never fills automatically")
		_expect(stage == before, "input board is immutable")
		stage = result["stage"]
		for i: int in before["arrows"].size():
			_expect(stage["arrows"][i] == before["arrows"][i], "every prior arrow is preserved")
		_expect(result["final"]["solvable"], "each step is solvable")
	var fill := PLACEMENT.generate(stage, _cells(), 100, 100, 2, 2, 77, {"mode": "fill", "flowSimilarity": 100, "participation": 100, "rules": [{"length": 99, "amount": 100, "unit": "count"}]})
	_expect(fill["error"] == "", "simple fill ignores logic rules")
	_expect(fill["primary_added"] == 0 and fill["filler_target"] == 46, "fill uses remaining cells and adds no logic pass")
	_expect(fill["filler_added"] > 0 and fill["final"]["solvable"], "fill is bounded and solvable")

func _test_regions() -> void:
	var stage := _board()
	var raw: Array = []
	for cell: Vector2i in _cells(1, 6):
		raw.append([cell.x, cell.y])
	var settings := {"mode": "logic", "scopes": [{"cells": raw, "values": {"stage1": 10, "flowSimilarity": 90}, "rules": []}]}
	var length_settings: Dictionary = settings.duplicate(true)
	length_settings["rules"] = [{"length": 6, "amount": 2, "unit": "count"}]
	length_settings["scopes"][0]["rules"] = [{"length": 6, "amount": 1, "unit": "count"}]
	var lengths := PLACEMENT.generate(stage, _cells(), 20, 0, 2, 3, 42, length_settings)
	var count := 0
	for arrow: Dictionary in lengths["stage"]["arrows"]:
		if arrow["cells"].size() == 6:
			count += 1
	_expect(count == 2, "global length count includes regional count")
	var first := PLACEMENT.generate(stage, _cells(), 20, 0, 2, 2, 42, settings)
	_expect(first["error"] == "" and first["primary_target"] == 18, "whole board combines regional 10% and remaining-area 20%")
	var second := PLACEMENT.generate(first["stage"], _cells(), 20, 0, 2, 2, 43, settings)
	_expect(second["primary_target"] == 18, "regional denominator stays fixed")
	for arrow: Dictionary in second["stage"]["arrows"]:
		var left: bool = arrow["head_cell"].x <= 6
		for cell: Vector2i in arrow["cells"]:
			_expect((cell.x <= 6) == left, "whole arrow stays in its region")
	var selected := PLACEMENT.generate(second["stage"], _cells(1, 6), 20, 0, 2, 2, 44, {"mode": "logic"})
	_expect(selected["primary_target"] == 12, "selected-area percentage uses its full 60 cells")
	for arrow: Dictionary in selected["stage"]["arrows"].slice(second["stage"]["arrows"].size()):
		for cell: Vector2i in arrow["cells"]:
			_expect(cell.x <= 6, "selected-region addition does not escape")
	var fill := PLACEMENT.generate(selected["stage"], _cells(1, 6), 0, 50, 2, 2, 45, {"mode": "fill"})
	_expect(fill["error"] == "", "selected-area fill succeeds")
	for arrow: Dictionary in fill["stage"]["arrows"].slice(selected["stage"]["arrows"].size()):
		for cell: Vector2i in arrow["cells"]:
			_expect(cell.x <= 6, "selected fill does not escape")

func _test_previous_flow() -> void:
	var stage := _board()
	var source := {"id": "MANUAL", "head_cell": Vector2i(4, 4), "cells": [Vector2i(4, 4), Vector2i(4, 5), Vector2i(4, 6), Vector2i(5, 6), Vector2i(6, 6), Vector2i(7, 6)], "direction": "UP"}
	stage["arrows"].append(source)
	var result := PLACEMENT.generate(stage, _cells(), 5, 0, 6, 6, 42, {"mode": "logic", "flowSimilarity": 100})
	_expect(result["error"] == "" and result["primary_added"] == 6, "flow can reference an earlier manual arrow")
	var companion: Dictionary = result["stage"]["arrows"][1]
	var offset: Vector2i = companion["head_cell"] - source["head_cell"]
	_expect(companion["direction"] == source["direction"] and offset.y == 0, "new flow is parallel to the old body")
	for i: int in 6:
		_expect(companion["cells"][i] == source["cells"][i] + offset, "earlier body's bends are preserved")


func _test_context_metrics() -> void:
	var old := {"id": "OLD", "head_cell": Vector2i(8, 3), "cells": [Vector2i(8, 3), Vector2i(7, 3)], "direction": "RIGHT"}
	var new := {"id": "NEW", "head_cell": Vector2i(3, 3), "cells": [Vector2i(3, 3), Vector2i(2, 3)], "direction": "RIGHT"}
	_expect(METRICS.measure([new], Vector2i(12, 10))["blocked_ratio"] == 0, "isolated new arrow is free")
	_expect(METRICS.measure([new], Vector2i(12, 10), [old, new])["blocked_ratio"] == 1, "new blocked ratio includes existing arrows")
	var blocker := {"id": "BLOCKER", "head_cell": Vector2i(11, 3), "cells": [Vector2i(11, 3), Vector2i(10, 3)], "direction": "RIGHT"}
	_expect(METRICS.measure([blocker], Vector2i(12, 10), [old, blocker])["blocker_ratio"] == 1, "new blocker ratio includes existing dependents")

func _test_unsolvable_and_shortage() -> void:
	var stage := _board()
	stage["arrows"] = [{"id": "A", "head_cell": Vector2i(3, 4), "cells": [Vector2i(3, 4), Vector2i(2, 4)], "direction": "RIGHT"}, {"id": "B", "head_cell": Vector2i(6, 4), "cells": [Vector2i(6, 4), Vector2i(7, 4)], "direction": "LEFT"}]
	var before: Dictionary = stage.duplicate(true)
	_expect(not PLACEMENT.generate(stage, _cells(), 20, 0, 2, 2, 42, {"mode": "logic"})["error"].is_empty(), "unsolvable manual board rejects further placement")
	_expect(stage == before, "rejected step changes nothing")
	stage = _board()
	var first := PLACEMENT.generate(stage, _cells(), 70, 0, 2, 2, 42, {"mode": "logic"})
	var second := PLACEMENT.generate(first["stage"], _cells(), 70, 0, 2, 2, 43, {"mode": "logic"})
	_expect(second["error"] == "", "partial addition can be reviewed")
	_expect(second["primary_target"] == 84 and second["primary_added"] < 84, "shortage retains original requested amount")
	var small := PLACEMENT.generate(_board(), _cells(), 5, 0, 5, 5, 42, {"mode": "logic"})
	_expect(small["primary_target"] == 6 and small["primary_added"] == 5, "a step does not exceed its requested budget to fit another arrow")

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures += 1
		printerr("FAIL: " + message)
