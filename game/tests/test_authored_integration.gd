extends SceneTree
const GAME := preload("res://scripts/main.gd")
const CATALOG := preload("res://scripts/stage_catalog.gd")
const ANALYZER := preload("res://addons/pickup_core/dependency_analyzer.gd")
var _failures := PackedStringArray()

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	_expect(CATALOG.reload_catalog()["is_valid"], "Real tool export loads")
	var ids := CATALOG.get_stage_ids()
	if ids.is_empty():
		_finish()
		return
	var game = GAME.new()
	_expect(game.initialize_game()["event"] == "stage_loaded", "First authored stage starts immediately")
	var original: Dictionary = game.active_stage_definition.duplicate(true)
	var analysis: Dictionary = ANALYZER.analyze(original["arrows"], original["grid_size"])
	var first_id := ""
	var tap_position := Vector2.ZERO
	for available_id: String in analysis["solution_order"]:
		if not preload("res://addons/pickup_core/path_rule.gd").evaluate(available_id, original["arrows"], original["grid_size"])["is_extractable"]:
			continue
		for position: Vector2 in game.get_arrow_screen_positions(available_id):
			if game.get_arrow_id_at_position(position) == available_id:
				first_id = available_id
				tap_position = position
				break
		if not first_id.is_empty():
			break
	_expect(not first_id.is_empty(), "An extractable body cell is visible")
	_tap(game, tap_position)
	_expect(game.board_state.pending_extraction_arrow_id == first_id, "Real coordinate tap requests extraction")
	game.complete_active_extraction()
	_expect(game.board_state.remaining_arrows.size() == original["arrows"].size() - 1, "Tap removes one arrow")
	_expect(game.restart_stage()["event"] == "stage_loaded", "Restart loads original snapshot")
	_expect(game.board_state.remaining_arrows == original["arrows"], "Restart restores all original coordinates")
	# Refreshing the catalog cannot mutate a stage already in play.
	CATALOG.reload_catalog("res://tests/fixtures/stages.json")
	_expect(game.active_stage_definition == original, "Catalog refresh preserves current map")
	CATALOG.reload_catalog()
	var removed := 0
	for index: int in ids.size():
		var stage: Dictionary = CATALOG.get_stage(ids[index])
		_expect(game.board_state.active_stage_id == ids[index], "Game follows export order")
		_expect(game.active_stage_definition == stage, "Every transition updates active map metadata")
		var solution: Dictionary = ANALYZER.analyze(stage["arrows"], stage["grid_size"])
		_expect(solution["has_complete_solution"], "Published map remains solvable")
		for arrow_id: String in solution["solution_order"]:
			_expect(game.select_arrow_id(arrow_id)["event"] == "extraction_requested", "Authored arrow can be extracted")
			game.complete_active_extraction()
			removed += 1
		var result: Dictionary = game.advance_after_clear()
		_expect(result["event"] == ("prototype_complete" if index == ids.size() - 1 else "stage_loaded"), "Next map and final completion work")
	game.free()
	print("Real authored stages: %d maps, %d arrows cleared" % [ids.size(), removed])
	if OS.get_cmdline_user_args().has("--capture"):
		await _capture()
	_finish()

func _tap(game, pos: Vector2) -> void:
	var down := InputEventScreenTouch.new()
	down.position = pos
	down.pressed = true
	game._unhandled_input(down)
	var up := InputEventScreenTouch.new()
	up.position = pos
	up.pressed = false
	game._unhandled_input(up)

func _capture() -> void:
	var game = GAME.new()
	root.add_child(game)
	await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://docs/tool-map-integration/game-stage-list.png")
	game.start_game()
	await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("res://docs/tool-map-integration/game-authored-stage.png")
	game.free()

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures.append(message)

func _finish() -> void:
	if _failures.is_empty():
		print("Authored integration tests passed")
		quit(0)
	else:
		for failure: String in _failures:
			push_error(failure)
		quit(1)
