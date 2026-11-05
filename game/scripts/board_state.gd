class_name GameBoardState
extends "res://addons/pickup_core/board_state.gd"

const STAGE_CATALOG := preload("res://scripts/stage_catalog.gd")


func load_stage(stage_id: String) -> Dictionary:
	var stage_definition: Dictionary = STAGE_CATALOG.get_stage(stage_id)
	if stage_definition.is_empty():
		return _result("load_failed")
	return load_stage_definition(stage_definition)


func advance_after_clear() -> Dictionary:
	if phase != Phase.CLEARED:
		return _result("advance_ignored")

	var stage_ids := STAGE_CATALOG.get_stage_ids()
	var current_index := stage_ids.find(active_stage_id)
	if current_index < 0 or current_index == stage_ids.size() - 1:
		phase = Phase.PROTOTYPE_COMPLETE
		prototype_completed.emit()
		_emit_state_changed()
		return _result("prototype_complete")

	var next_stage_id: String = stage_ids[current_index + 1]
	next_stage_requested.emit(next_stage_id)
	return load_stage(next_stage_id)


