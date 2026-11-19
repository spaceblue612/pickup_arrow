class_name EditorPlacement
extends RefCounted

const ANALYZER := preload("dependency_analyzer.gd")
const METRICS := preload("placement_metrics.gd")
const VALIDATOR := preload("stage_validator.gd")
const NEAR_FLOW := preload("near_flow_path.gd")
const STEPS := [Vector2i.UP, Vector2i.DOWN, Vector2i.LEFT, Vector2i.RIGHT]
const NAMES := ["UP", "DOWN", "LEFT", "RIGHT"]


static func generate(stage: Dictionary, target_cells: Array, stage1_percent: float, fill_percent: float, min_length: int, max_length: int, seed_value: int, settings: Dictionary = {}) -> Dictionary:
	var grid: Vector2i = stage["grid_size"]
	var target: Dictionary = {}
	for cell: Variant in target_cells:
		if not (cell is Vector2i) or cell.x < 1 or cell.y < 1 or cell.x > grid.x or cell.y > grid.y or target.has(cell):
			return {"error": "생성 영역의 좌표가 잘못되었습니다."}
		target[cell] = true
	if min_length < 2 or max_length < min_length or max_length > 10000 or stage1_percent < 0 or stage1_percent > 100 or fill_percent < 0 or fill_percent > 100:
		return {"error": "생성 비율 또는 길이 범위가 잘못되었습니다."}
	if not _valid_flow(settings):
		return {"error": "모양 반복·주변 밀착·흐름 추종은 0~100의 수치여야 합니다."}
	for scope: Dictionary in settings.get("scopes", []):
		if not _valid_flow(scope.get("values", {})):
			return {"error": "영역의 모양 반복·주변 밀착·흐름 추종은 0~100의 수치여야 합니다."}
	if settings.has("mode"):
		if settings["mode"] not in ["logic", "fill"]:
			return {"error": "지원하지 않는 배치 방식입니다."}
		return _generate_step(stage, target, stage1_percent, fill_percent, min_length, max_length, seed_value, settings)
	var occupied: Dictionary = {}
	for cell: Vector2i in stage["blocked_cells"]:
		occupied[cell] = true
	for arrow: Dictionary in stage["arrows"]:
		for cell: Vector2i in arrow["cells"]:
			occupied[cell] = true
	var free: Array = []
	for cell: Vector2i in target:
		if not occupied.has(cell):
			free.append(cell)
	if free.is_empty():
		return {"error": "대상에 빈 배치 가능 칸이 없습니다."}
	var result: Dictionary = stage.duplicate(true)
	var initial_count: int = result["arrows"].size()
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var primary_target := roundi(free.size() * stage1_percent / 100.0)
	settings = settings.duplicate(true)
	settings["near_reference_cells"] = target
	settings["initial_count"] = initial_count
	var primary_added := 0
	var reserved: Dictionary = {}
	var near_reserved: Dictionary = {}
	for scope: Dictionary in settings.get("scopes", []):
		var scoped_free: Array = []
		for raw: Array in scope.get("cells", []):
			var cell := Vector2i(int(raw[0]), int(raw[1]))
			if target.has(cell) and not reserved.has(cell) and not occupied.has(cell):
				scoped_free.append(cell)
				reserved[cell] = true
		if scoped_free.is_empty():
			continue
		var scoped_settings: Dictionary = scope.get("values", {}).duplicate(true)
		if not scoped_settings.has("flowSimilarity"):
			scoped_settings["flowSimilarity"] = settings.get("flowSimilarity", 0)
		for field: String in ["proximity", "flowFollow"]:
			if not scoped_settings.has(field):
				scoped_settings[field] = settings.get(field, 0)
		var near_scope: Dictionary = {}
		for raw: Array in scope.get("cells", []):
			var reference := Vector2i(int(raw[0]), int(raw[1]))
			if target.has(reference):
				near_scope[reference] = true
				near_reserved[reference] = true
		scoped_settings["near_reference_cells"] = near_scope
		scoped_settings["rules"] = scope.get("rules", [])
		scoped_settings["initial_count"] = result["arrows"].size()
		var scope_goal := roundi(scoped_free.size() * float(scoped_settings.get("stage1", stage1_percent)) / 100.0)
		primary_added += _fill(result, scoped_free, occupied, scope_goal, min_length, max_length, rng, scoped_settings)
	var unreserved: Array = []
	for cell: Vector2i in free:
		if not reserved.has(cell):
			unreserved.append(cell)
	if not unreserved.is_empty():
		var rest_reference: Dictionary = {}
		for cell: Vector2i in target:
			if not near_reserved.has(cell):
				rest_reference[cell] = true
		settings["near_reference_cells"] = rest_reference
		primary_added += _fill(result, unreserved, occupied, maxi(0, primary_target - primary_added), min_length, max_length, rng, settings)
	var primary: Array = result["arrows"].slice(initial_count)
	var primary_metrics := METRICS.measure(primary, grid)
	var filler_target := 0
	var filler_added := 0
	var filled_scopes: Dictionary = {}
	for scope: Dictionary in settings.get("scopes", []):
		var scoped_free: Array = []
		for raw: Array in scope.get("cells", []):
			var cell := Vector2i(int(raw[0]), int(raw[1]))
			if target.has(cell) and not filled_scopes.has(cell) and not occupied.has(cell):
				scoped_free.append(cell)
				filled_scopes[cell] = true
		if scoped_free.is_empty():
			continue
		var values: Dictionary = scope.get("values", {})
		var goal := roundi(scoped_free.size() * float(values.get("fill", fill_percent)) / 100.0)
		filler_target += goal
		filler_added += _fill(result, scoped_free, occupied, goal, min_length, max_length, rng, {"uniformity": values.get("uniformity", settings.get("uniformity", 0)), "flowSimilarity": values.get("flowSimilarity", settings.get("flowSimilarity", 0))})
	var filler_free: Array = []
	for cell: Vector2i in free:
		if not occupied.has(cell) and not filled_scopes.has(cell):
			filler_free.append(cell)
	var rest_goal := roundi(filler_free.size() * fill_percent / 100.0)
	filler_target += rest_goal
	if not filler_free.is_empty():
		filler_added += _fill(result, filler_free, occupied, rest_goal, min_length, max_length, rng, {"uniformity": settings.get("uniformity", 0), "flowSimilarity": settings.get("flowSimilarity", 0)})
	if result["arrows"].is_empty():
		return {"error": "화살을 생성하지 못했습니다. 비율 또는 영역을 변경해 주세요."}
	var validation: Dictionary = VALIDATOR.validate_stage(result, VALIDATOR.AUTHORING_MIN_ARROW_LENGTH)
	var final_metrics := METRICS.measure(result["arrows"], grid)
	if not validation["is_valid"] or not final_metrics.get("solvable", false):
		return {"error": "최종 보드가 유효하지 않거나 해결할 수 없습니다."}
	var deviations: Array = []
	for field: String in ["bends", "participation", "blocker"]:
		if settings.has(field):
			var metric: String = {"bends": "turn_ratio", "participation": "blocked_ratio", "blocker": "blocker_ratio"}[field]
			var actual := float(primary_metrics[metric]) * 100.0
			if absf(actual - float(settings[field])) > 5.0:
				deviations.append("%s 요청 %.1f%% / 실제 %.1f%%" % [field, float(settings[field]), actual])
	var lengths: Dictionary = {}
	for arrow: Dictionary in primary:
		var length: int = arrow["cells"].size()
		lengths[length] = int(lengths.get(length, 0)) + 1
	for rule: Dictionary in settings.get("rules", []):
		var length := int(rule["length"])
		var actual := int(lengths.get(length, 0))
		var requested := roundi(float(rule["amount"]) * primary.size() / 100.0) if rule["unit"] == "percent" else int(rule["amount"])
		if actual != requested:
			deviations.append("%d칸 길이 요청 %d개 / 실제 %d개" % [length, requested, actual])
	var groups: Dictionary = {}
	for arrow: Dictionary in stage["arrows"]:
		groups[arrow["id"]] = "existing"
	for arrow: Dictionary in primary:
		groups[arrow["id"]] = "primary"
	for arrow: Dictionary in result["arrows"].slice(initial_count + primary.size()):
		groups[arrow["id"]] = "filler"
	return {"groups": groups, "deviations": deviations, "error": "", "stage": result, "primary": primary_metrics, "final": final_metrics, "primary_target": primary_target, "primary_added": primary_added, "filler_target": filler_target, "filler_added": filler_added}


static func _fill(stage: Dictionary, free: Array, occupied: Dictionary, goal: int, min_length: int, max_length: int, rng: RandomNumberGenerator, settings: Dictionary = {}) -> int:
	var added := 0
	var failures := 0
	var ids: Dictionary = {}
	for arrow: Dictionary in stage["arrows"]:
		ids[arrow["id"]] = true
	var planned: Array = []
	var restricted: Dictionary = {}
	for rule: Dictionary in settings.get("rules", []):
		var length := int(rule["length"])
		var amount := int(rule["amount"])
		if rule["unit"] == "percent":
			amount = roundi(float(goal) / ((min_length + max_length) * 0.5) * float(rule["amount"]) / 100.0)
		for existing: Dictionary in stage["arrows"].slice(int(settings.get("rule_initial_count", settings.get("initial_count", stage["arrows"].size())))):
			if existing["cells"].size() == length:
				amount -= 1
		restricted[length] = true
		for i: int in maxi(0, mini(amount, 5000)):
			planned.append(length)
	var free_set: Dictionary = {}
	for cell: Vector2i in free:
		free_set[cell] = true
	var proximity := float(settings.get("proximity", 0))
	var flow_follow := float(settings.get("flowFollow", 0))
	var reference_index: Dictionary = {}
	var reference_cells: Dictionary = settings.get("near_reference_cells", settings.get("reference_cells", free_set))
	if proximity > 0.0 or flow_follow > 0.0:
		for arrow: Dictionary in stage["arrows"]:
			NEAR_FLOW.add_reference(reference_index, arrow["cells"], reference_cells)
	while added < goal and failures < 600:
		var length := rng.randi_range(min_length, maxi(min_length, mini(max_length, goal - added)))
		if not planned.is_empty():
			length = int(planned[0])
		elif restricted.has(length):
			failures += 1
			continue
		if settings.get("bounded", false) and length > goal - added:
			break
		var cells: Array = []
		var index := 0
		var strength := float(settings.get("flowSimilarity", 0))
		if strength > 0.0 and rng.randf() * 100.0 < strength:
			var companion := _flow_candidate(stage["arrows"], length, free_set, occupied, rng, settings.get("reference_cells", free_set))
			if not companion.is_empty():
				cells = companion["cells"]
				index = NAMES.find(companion["direction"])
		if cells.is_empty():
			var head: Vector2i = free[rng.randi_range(0, free.size() - 1)]
			if proximity > 0.0 and not reference_index.is_empty() and rng.randf() * 100.0 < proximity:
				head = NEAR_FLOW.choose_head(free, occupied, reference_index, rng, float(settings.get("uniformity", 0)), proximity)
			elif float(settings.get("uniformity", 0)) > rng.randf() * 100.0:
				var best_score := INF
				for sample: int in 12:
					var candidate: Vector2i = free[rng.randi_range(0, free.size() - 1)]
					var score := 0.0
					for cell: Vector2i in occupied:
						if candidate.distance_squared_to(cell) <= 16:
							score += 1.0
					if score < best_score and not occupied.has(candidate):
						best_score = score
						head = candidate
			if occupied.has(head):
				failures += 1
				continue
			index = rng.randi_range(0, 3)
			cells = [head]
			var local := {head: true}
			var body: Vector2i = head - STEPS[index]
			if not free_set.has(body) or occupied.has(body):
				failures += 1
				continue
			cells.append(body)
			local[body] = true
			var guide: Dictionary = {}
			while cells.size() < length:
				var options: Array = []
				for step: Vector2i in STEPS:
					var next: Vector2i = cells.back() + step
					if free_set.has(next) and not occupied.has(next) and not local.has(next):
						options.append(next)
				if options.is_empty():
					break
				var guided: Dictionary = {}
				if flow_follow > 0.0 and not reference_index.is_empty() and rng.randf() * 100.0 < flow_follow:
					guided = NEAR_FLOW.guide_step(cells.back(), options, reference_index, guide, rng)
				var straight: Vector2i = cells.back() + (cells.back() - cells[cells.size() - 2])
				if guided.is_empty() and options.has(straight) and rng.randf() > float(settings.get("bends", 30)) / 100.0:
					options = [straight]
				var next: Vector2i
				if not guided.is_empty():
					next = guided["cell"]
					guide = guided["guide"]
				elif proximity > 0.0 and not reference_index.is_empty() and rng.randf() * 100.0 < proximity:
					next = NEAR_FLOW.choose_close(options, reference_index, rng)
					guide = {}
				else:
					next = options[rng.randi_range(0, options.size() - 1)]
					guide = {}
				cells.append(next)
				local[next] = true
			if cells.size() != length:
				failures += 1
				continue
		var head: Vector2i = cells[0]
		var id := "AUTO-%d" % rng.randi()
		while ids.has(id):
			id = "AUTO-%d" % rng.randi()
		stage["arrows"].append({"id": id, "head_cell": head, "cells": cells, "direction": NAMES[index]})
		var analysis: Dictionary = ANALYZER.analyze(stage["arrows"], stage["grid_size"])
		if not analysis["error"].is_empty() or not analysis["has_complete_solution"]:
			stage["arrows"].pop_back()
			failures += 1
			continue
		var primary: Array = stage["arrows"].slice(int(settings.get("initial_count", stage["arrows"].size() - 1)))
		var measured: Dictionary = METRICS.measure(primary, stage["grid_size"], stage["arrows"] if settings.get("contextual", false) else [])
		var desired := 0.0
		var measured_value := 0.0
		var controls := 0
		for field: String in ["participation", "blocker"]:
			if settings.has(field):
				controls += 1
				desired += float(settings[field]) / 100.0
				measured_value += float(measured["blocked_ratio" if field == "participation" else "blocker_ratio"])
		if controls > 0 and rng.randf() < absf(desired - measured_value) / controls * 0.8:
			stage["arrows"].pop_back()
			failures += 1
			continue
		if not planned.is_empty():
			planned.pop_front()
		ids[id] = true
		for cell: Vector2i in cells:
			occupied[cell] = true
		if proximity > 0.0 or flow_follow > 0.0:
			NEAR_FLOW.add_reference(reference_index, cells, reference_cells)
		added += cells.size()
		failures = 0
	return added


static func _valid_flow(settings: Dictionary) -> bool:
	for field: String in ["flowSimilarity", "proximity", "flowFollow"]:
		var value: Variant = settings.get(field, 0)
		if not (value is int or value is float) or not is_finite(float(value)) or float(value) < 0.0 or float(value) > 100.0:
			return false
	return true


# Shared by editor placement and the laboratory parallel-flow behavior.
static func translate_flow(shape: Array, offset: Vector2i, allowed: Dictionary, occupied: Dictionary) -> Array:
	var translated: Array = []
	for cell: Vector2i in shape:
		var next := cell + offset
		if not allowed.has(next) or occupied.has(next):
			return []
		translated.append(next)
	return translated


static func _flow_candidate(arrows: Array, length: int, allowed: Dictionary, occupied: Dictionary, rng: RandomNumberGenerator, reference_cells: Dictionary) -> Dictionary:
	var sources: Array = []
	for arrow: Dictionary in arrows:
		if arrow["cells"].size() != length:
			continue
		var in_scope := true
		for cell: Vector2i in arrow["cells"]:
			if not reference_cells.has(cell):
				in_scope = false
				break
		if in_scope:
			sources.append(arrow)
	if sources.is_empty():
		return {}
	for attempt: int in 32:
		var source: Dictionary = sources[rng.randi_range(0, sources.size() - 1)]
		var shape: Array = source["cells"]
		var first_step: Vector2i = shape[1] - shape[0]
		var perpendicular := Vector2i(-first_step.y, first_step.x)
		var distance := rng.randi_range(1, 4) * (-1 if rng.randi_range(0, 1) == 0 else 1)
		var translated := translate_flow(shape, perpendicular * distance, allowed, occupied)
		if not translated.is_empty():
			return {"cells": translated, "direction": source["direction"]}
	return {}


# Interactive steps use a fixed target-area denominator and preserve all prior work.
static func _generate_step(stage: Dictionary, target: Dictionary, logic_percent: float, fill_percent: float, minimum: int, maximum: int, seed_value: int, settings: Dictionary) -> Dictionary:
	if not stage["arrows"].is_empty():
		var before := ANALYZER.analyze(stage["arrows"], stage["grid_size"])
		if not before.get("has_complete_solution", false):
			return {"error": "현재 보드를 풀 수 없습니다. 막힌 관계를 수정한 뒤 다시 추가해 주세요."}
	var blocked: Dictionary = {}
	var occupied: Dictionary = {}
	for cell: Vector2i in stage["blocked_cells"]:
		blocked[cell] = true
		occupied[cell] = true
	for arrow: Dictionary in stage["arrows"]:
		for cell: Vector2i in arrow["cells"]:
			occupied[cell] = true
	var usable: Dictionary = {}
	for cell: Vector2i in target:
		if not blocked.has(cell):
			usable[cell] = true
	var areas: Array = []
	var reserved: Dictionary = {}
	for scope: Dictionary in settings.get("scopes", []):
		var area: Dictionary = {}
		for raw: Array in scope.get("cells", []):
			var cell := Vector2i(int(raw[0]), int(raw[1]))
			if usable.has(cell) and not reserved.has(cell):
				area[cell] = true
				reserved[cell] = true
		var values := settings.duplicate(true)
		values.erase("scopes")
		values.merge(scope.get("values", {}), true)
		values["rules"] = scope.get("rules", [])
		areas.append({"cells": area, "values": values})
	var rest: Dictionary = {}
	for cell: Vector2i in usable:
		if not reserved.has(cell):
			rest[cell] = true
	areas.append({"cells": rest, "values": settings, "global": true})
	var result: Dictionary = stage.duplicate(true)
	var initial: int = stage["arrows"].size()
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var requested := 0
	var added := 0
	var deviations: Array = []
	var fill_mode: bool = settings["mode"] == "fill"
	for area: Dictionary in areas:
		var values: Dictionary = area["values"].duplicate(true)
		var free: Array = []
		for cell: Vector2i in area["cells"]:
			if not occupied.has(cell):
				free.append(cell)
		var percent := float(values.get("fill", fill_percent) if fill_mode else values.get("stage1", logic_percent))
		if not is_finite(percent) or percent < 0.0 or percent > 100.0:
			return {"error": "추가·채움 비율은 0~100이어야 합니다."}
		var goal := roundi((free.size() if fill_mode else area["cells"].size()) * percent / 100.0)
		requested += goal
		if free.is_empty() or goal == 0:
			continue
		var start: int = result["arrows"].size()
		if fill_mode:
			values = {"uniformity": values.get("uniformity", 0)}
		else:
			values["contextual"] = true
			values["reference_cells"] = area["cells"]
		values["initial_count"] = start
		if area.get("global", false):
			values["rule_initial_count"] = initial
		values["bounded"] = true
		added += _fill(result, free, occupied, mini(goal, free.size()), minimum, maximum, rng, values)
		if not fill_mode:
			var measured := METRICS.measure(result["arrows"].slice(start), stage["grid_size"], result["arrows"])
			for field: String in ["bends", "participation", "blocker"]:
				if values.has(field):
					var metric: String = {"bends": "turn_ratio", "participation": "blocked_ratio", "blocker": "blocker_ratio"}[field]
					var actual := float(measured[metric]) * 100.0
					if absf(actual - float(values[field])) > 5.0:
						deviations.append("%s 요청 %.1f%% / 실제 %.1f%%" % [field, float(values[field]), actual])
			var counts: Dictionary = {}
			var rule_start: int = initial if area.get("global", false) else start
			for arrow: Dictionary in result["arrows"].slice(rule_start):
				var length: int = arrow["cells"].size()
				counts[length] = int(counts.get(length, 0)) + 1
			for rule: Dictionary in values.get("rules", []):
				var actual := int(counts.get(int(rule["length"]), 0))
				var expected := roundi(float(rule["amount"]) * (result["arrows"].size() - rule_start) / 100.0) if rule["unit"] == "percent" else int(rule["amount"])
				if actual != expected:
					deviations.append("%d칸 길이 요청 %d개 / 실제 %d개" % [int(rule["length"]), expected, actual])
	if added == 0:
		return {"error": "추가할 화살을 만들지 못했습니다. 빈칸·비율·길이 조건을 확인해 주세요."}
	var validation := VALIDATOR.validate_stage(result, VALIDATOR.AUTHORING_MIN_ARROW_LENGTH)
	var final := METRICS.measure(result["arrows"], stage["grid_size"])
	if not validation["is_valid"] or not final.get("solvable", false):
		return {"error": "추가 결과가 유효하지 않거나 전체 보드를 풀 수 없습니다."}
	var primary := METRICS.measure([] if fill_mode else result["arrows"].slice(initial), stage["grid_size"], result["arrows"])
	var groups: Dictionary = {}
	for i: int in result["arrows"].size():
		groups[result["arrows"][i]["id"]] = "existing" if i < initial else ("filler" if fill_mode else "primary")
	return {"error": "", "seed": seed_value, "stage": result, "groups": groups, "deviations": deviations, "primary": primary, "final": final, "primary_target": 0 if fill_mode else requested, "primary_added": 0 if fill_mode else added, "filler_target": requested if fill_mode else 0, "filler_added": added if fill_mode else 0}
