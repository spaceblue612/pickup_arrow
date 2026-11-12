extends SceneTree
const GAME := preload("res://scripts/main.gd")
const FIXTURE := preload("res://tests/stage_fixture.gd")
const AUDIO := preload("res://scripts/arrow_audio.gd")
var _failures := PackedStringArray()

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	FIXTURE.install()
	var game = GAME.new()
	game.initialize_game()
	# B occupies [2,1], can leave left; touching a cell corner still selects it.
	var center: Vector2 = game.get_arrow_screen_position("B")
	var corner := center + Vector2(game._cell_size() * 0.43, game._cell_size() * 0.43)
	_touch(game, corner, true)
	_expect(game.board_state.pending_extraction_arrow_id.is_empty(), "Touch down never extracts")
	_touch(game, corner, false)
	_expect(game.board_state.pending_extraction_arrow_id == "B", "Whole occupied cell selects on release")
	game.restart_stage()
	_touch(game, center, true)
	var drag := InputEventScreenDrag.new()
	drag.position = center + Vector2(50, 0)
	game._unhandled_input(drag)
	_touch(game, center, false)
	_expect(game.board_state.pending_extraction_arrow_id.is_empty(), "Moving away and returning cancels selection")
	game.restart_stage()
	# Crossing a cell border under the pan threshold cannot switch selection.
	var boundary := center + Vector2(game._cell_size() * 0.48, 0)
	_touch(game, boundary, true)
	_touch(game, boundary + Vector2(5, 0), false)
	_expect(game.board_state.pending_extraction_arrow_id.is_empty(), "Different release cell cancels even a tiny move")
	_touch(game, center, true)
	var canceled := InputEventScreenTouch.new()
	canceled.position = center
	canceled.canceled = true
	game._unhandled_input(canceled)
	_expect(game.board_state.pending_extraction_arrow_id.is_empty(), "System-canceled touch never extracts")
	var short_motion: Dictionary = game.get_extraction_motion("B")
	var long_arrow: Dictionary = game.board_state.remaining_arrows[0].duplicate(true)
	long_arrow["id"] = "LONG"
	long_arrow["cells"] = []
	for i: int in 40:
		long_arrow["cells"].append(Vector2i(2, 2 + i))
	game.board_state.remaining_arrows.append(long_arrow)
	var long_motion: Dictionary = game.get_extraction_motion("LONG")
	_expect(is_equal_approx(short_motion["duration"], 0.35), "Short-arrow baseline is 350ms")
	_expect(is_equal_approx(long_motion["duration"], short_motion["duration"]), "Long tail exits within the same duration")
	_expect(long_motion["speed_pixels_per_second"] > short_motion["speed_pixels_per_second"], "Long arrow receives higher speed")
	game.long_arrow_extra_seconds = 0.1
	_expect(is_equal_approx(game.get_extraction_motion("LONG")["duration"], 0.45), "Long duration can be tuned separately")
	game.free()
	var audio = AUDIO.new()
	root.add_child(audio)
	for length: int in [2, 8, 33]:
		audio.play_extraction(length, 0.35)
		_expect(absf(audio.stream.get_length() - 0.35) <= 1.0 / 22050.0, "All sound variants match motion duration")
		_expect(is_equal_approx(audio.volume_db, -6.0), "Length does not raise playback volume")
		await create_timer(0.38).timeout
	audio.stop()
	audio.stream = null
	audio.free()
	await create_timer(0.06).timeout
	if _failures.is_empty():
		print("Arrow experience tests passed")
		quit(0)
	else:
		for failure: String in _failures:
			push_error(failure)
		quit(1)

func _touch(game, position: Vector2, pressed: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.position = position
	event.pressed = pressed
	game._unhandled_input(event)

func _expect(condition: bool, message: String) -> void:
	if not condition:
		_failures.append(message)
