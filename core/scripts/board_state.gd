class_name BoardState
extends RefCounted

const PATH_RULE := preload("path_rule.gd")
const STAGE_VALIDATOR := preload("stage_validator.gd")

enum Phase {
	LOADING,
	READY,
	EXTRACTING,
	CLEARED,
	PROTOTYPE_COMPLETE,
}

signal state_changed(state: Dictionary)
signal extraction_requested(arrow_id: String)
signal blocked_feedback_requested(arrow_id: String, blocking_arrow_ids: PackedStringArray)
signal stage_cleared(stage_id: String)
signal next_stage_requested(stage_id: String)
signal prototype_completed()

var active_stage_id := ""
var remaining_arrows: Array = []
var phase := Phase.LOADING
var pending_extraction_arrow_id := ""
var extracting_arrow_ids := PackedStringArray()
var grid_size := Vector2i.ZERO
var blocked_cells: Array[Vector2i] = []


func load_stage_definition(stage_definition: Dictionary) -> Dictionary:
	var validation := STAGE_VALIDATOR.validate_stage(stage_definition)
	if not validation["is_valid"]:
		return _result("load_failed")

	active_stage_id = stage_definition["id"]
	remaining_arrows = stage_definition["arrows"].duplicate(true)
	grid_size = stage_definition["grid_size"]
	blocked_cells.clear()
	for cell: Vector2i in stage_definition.get("blocked_cells", []):
		blocked_cells.append(cell)
	pending_extraction_arrow_id = ""
	extracting_arrow_ids.clear()
	phase = Phase.READY
	_emit_state_changed()
	return _result("stage_loaded")


func select_arrow(arrow_id: String, release_immediately: bool = false) -> Dictionary:
	if phase != Phase.READY:
		return _result("input_ignored")

	var path_result: Dictionary = PATH_RULE.evaluate(arrow_id, remaining_arrows, grid_size)
	if not path_result["error"].is_empty():
		return _result("selection_invalid", path_result)
	if not path_result["is_extractable"]:
		blocked_feedback_requested.emit(arrow_id, path_result["blocking_arrow_ids"])
		return _result("blocked", path_result)

	extracting_arrow_ids.append(arrow_id)
	pending_extraction_arrow_id = extracting_arrow_ids[0]
	if release_immediately:
		_remove_arrow(arrow_id)
	phase = Phase.READY if release_immediately and not remaining_arrows.is_empty() else Phase.EXTRACTING
	extraction_requested.emit(arrow_id)
	_emit_state_changed()
	return _result("extraction_requested", path_result)


func complete_extraction(arrow_id: String = "") -> Dictionary:
	var completed_id := pending_extraction_arrow_id if arrow_id.is_empty() else arrow_id
	if not extracting_arrow_ids.has(completed_id):
		return _result("completion_ignored")
	_remove_arrow(completed_id)
	extracting_arrow_ids.remove_at(extracting_arrow_ids.find(completed_id))
	pending_extraction_arrow_id = "" if extracting_arrow_ids.is_empty() else extracting_arrow_ids[0]
	if remaining_arrows.is_empty() and extracting_arrow_ids.is_empty():
		phase = Phase.CLEARED
		stage_cleared.emit(active_stage_id)
		_emit_state_changed()
		return _result("stage_cleared")
	phase = Phase.READY if not remaining_arrows.is_empty() else Phase.EXTRACTING
	_emit_state_changed()
	return _result("extraction_completed")


func get_state() -> Dictionary:
	return {
		"active_stage_id": active_stage_id,
		"remaining_arrow_ids": get_remaining_arrow_ids(),
		"phase": phase,
		"pending_extraction_arrow_id": pending_extraction_arrow_id,
		"grid_size": grid_size,
		"blocked_cells": blocked_cells.duplicate(),
	}


func get_remaining_arrow_ids() -> PackedStringArray:
	var arrow_ids := PackedStringArray()
	for arrow_data: Dictionary in remaining_arrows:
		arrow_ids.append(arrow_data["id"])
	return arrow_ids


func _remove_arrow(arrow_id: String) -> void:
	for index: int in remaining_arrows.size():
		if remaining_arrows[index]["id"] == arrow_id:
			remaining_arrows.remove_at(index)
			return


func _emit_state_changed() -> void:
	state_changed.emit(get_state())


func _result(event: String, path_result: Dictionary = {}) -> Dictionary:
	return {
		"event": event,
		"state": get_state(),
		"path_result": path_result,
	}
