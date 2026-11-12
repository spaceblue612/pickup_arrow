extends RefCounted
const CATALOG := preload("res://scripts/stage_catalog.gd")
const ANALYZER := preload("res://addons/pickup_core/dependency_analyzer.gd")
static func install() -> void:
	CATALOG.reload_catalog("res://tests/fixtures/stages.json")
static func solution(stage: Dictionary) -> PackedStringArray:
	return ANALYZER.analyze(stage["arrows"], stage["grid_size"])["solution_order"]
