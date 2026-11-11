extends SceneTree
const GAME := preload("res://scripts/main.gd")
const BOARD := preload("res://scripts/board_state.gd")
var _failures := PackedStringArray()

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	var game = GAME.new()
	root.add_child(game)
	game.extraction_audio_enabled = false
	game.extraction_duration_seconds = 0.3
	var stage := {"id":"CONCURRENT", "grid_size":Vector2i(9,9), "arrows":[
		{"id":"A", "head_cell":Vector2i(2,2), "cells":[Vector2i(2,2),Vector2i(2,3)], "direction":"UP"},
		{"id":"B", "head_cell":Vector2i(2,1), "cells":[Vector2i(2,1),Vector2i(3,1)], "direction":"LEFT"},
		{"id":"C", "head_cell":Vector2i(5,2), "cells":[Vector2i(5,2),Vector2i(5,3)], "direction":"UP"},
		{"id":"D", "head_cell":Vector2i(5,1), "cells":[Vector2i(5,1),Vector2i(6,1)], "direction":"LEFT"}]}
	game._load_stage_definition(stage)
	_expect(game.select_arrow_id("A")["event"] == "blocked", "Stationary blockers prevent departure")
	_expect(game.select_arrow_id("B")["event"] == "extraction_requested", "B starts")
	await create_timer(0.08).timeout
	var b_progress: float = game.extracting_arrows["B"]["progress"]
	_expect(b_progress > 0.0, "B moves at its animation speed")
	_expect(game.select_arrow_id("C")["event"] == "blocked", "Stationary blocker still blocks during another animation")
	_expect(game.select_arrow_id("A")["event"] == "extraction_requested", "A starts while moving B is still visible")
	_expect(game.extracting_arrows.has("B") and game.extracting_arrows.has("A"), "Both arrows keep their visible geometry")
	_expect(is_equal_approx(game.extracting_arrows["B"]["progress"], b_progress), "Starting A never resets B progress")
	await create_timer(0.08).timeout
	_expect(game.extracting_arrows["B"]["progress"] > game.extracting_arrows["A"]["progress"], "Each animation retains its own start time")
	if OS.get_cmdline_user_args().has("--capture"):
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://docs/arrow-experience/concurrent-extraction.png")
	_expect(game.select_arrow_id("D")["event"] == "extraction_requested", "D starts independently")
	_expect(game.select_arrow_id("C")["event"] == "extraction_requested", "C follows moving D without collision")
	_expect(game.board_state.phase != BOARD.Phase.CLEARED, "Last departure does not clear before visual completion")
	game.complete_active_extraction("C")
	_expect(game.board_state.phase != BOARD.Phase.CLEARED, "Out-of-order completion waits for older moving arrows")
	await create_timer(0.35).timeout
	_expect(game.extracting_arrows.is_empty(), "Every arrow visually finishes")
	_expect(game.board_state.phase == BOARD.Phase.CLEARED, "Clear occurs after all tails exit")
	game._load_stage_definition(stage)
	game.select_arrow_id("B")
	game.restart_stage()
	_expect(game.extracting_arrows.is_empty(), "Restart cancels all old animations")
	await create_timer(0.35).timeout
	_expect(game.board_state.remaining_arrows.size() == 4, "Old callbacks cannot remove restarted arrows")
	game.free()
	await process_frame
	if _failures.is_empty():
		print("Concurrent extraction tests passed")
		quit(0)
	else:
		for failure: String in _failures:
			push_error(failure)
		quit(1)

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures.append(message)
