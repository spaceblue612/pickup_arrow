extends SceneTree

const ENGINE := preload("../scripts/generation_profiles/placement_engine.gd")
const ANALYZER := preload("../scripts/dependency_analyzer.gd")
var _failures: int = 0

func _init() -> void:
	_test_reproducible_parallel_flow()
	_test_invalid_recipe()
	quit(0 if _failures == 0 else 1)

func _test_reproducible_parallel_flow() -> void:
	var stage := {"id": "STAGE-TEST", "grid_size": Vector2i(20, 15), "blocked_cells": [], "arrows": []}
	var recipe := {"behavior": "parallel_flow/v1", "config": {"width": 20, "height": 15, "density": 35, "uniformity": 0, "minLength": 2, "maxLength": 8}, "companions": 3, "spacing": 1}
	var first: Dictionary = ENGINE.generate(stage, recipe, 42)
	var again: Dictionary = ENGINE.generate(stage, recipe, 42)
	_expect(first["error"].is_empty(), "parallel generation succeeds")
	_expect(first["stage"] == again["stage"], "same seed and recipe reproduce board")
	_expect(not first["relations"].is_empty(), "actual companion relationships are recorded")
	var analysis: Dictionary = ANALYZER.analyze(first["stage"]["arrows"], Vector2i(20, 15))
	_expect(analysis["has_complete_solution"], "generated board is solvable")
	var occupied: int = 0
	for arrow: Dictionary in first["stage"]["arrows"]:
		occupied += arrow["cells"].size()
	_expect(occupied < 150, "sparse target does not fill the board")

func _test_invalid_recipe() -> void:
	var stage := {"id": "STAGE-TEST", "grid_size": Vector2i(12, 9), "blocked_cells": [], "arrows": []}
	_expect(not ENGINE.generate(stage, {"config": "invalid"}, 1)["error"].is_empty(), "invalid config returns a failure")
	var recipe := {"behavior": "random_fill/v1", "config": {"width": 12, "height": 9, "density": 35.5, "uniformity": 0, "minLength": 2, "maxLength": 8}, "companions": 2, "spacing": 1}
	_expect(not ENGINE.generate(stage, recipe, 1)["error"].is_empty(), "fractional settings are rejected")

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures += 1
		printerr("FAIL: " + message)
