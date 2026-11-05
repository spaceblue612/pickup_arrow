extends RefCounted

const PLACEMENT := preload("../editor_placement.gd")
const ANALYZER := preload("../dependency_analyzer.gd")
const VALIDATOR := preload("../stage_validator.gd")

static func generate(stage: Dictionary, recipe: Dictionary, seed_value: int) -> Dictionary:
	if not (recipe.get("config") is Dictionary):
		return {"error": "Placement config must be an object"}
	var config: Dictionary = recipe["config"]
	for field: String in ["width", "height", "density", "uniformity", "minLength", "maxLength"]:
		var value: Variant = config.get(field)
		if not (value is int or value is float) or not is_finite(float(value)) or value != int(value):
			return {"error": "Invalid config field: " + field}
	for field: String in ["companions", "spacing"]:
		var value: Variant = recipe.get(field)
		if not (value is int or value is float) or not is_finite(float(value)) or value != int(value):
			return {"error": "Invalid behavior parameter: " + field}
	var behavior: String = recipe.get("behavior", "")
	if behavior not in ["random_fill/v1", "parallel_flow/v1"]:
		return {"error": "Unknown placement behavior"}
	var grid: Vector2i = stage["grid_size"]
	var cells: Array = []
	var blocked: Dictionary = {}
	for cell: Vector2i in stage["blocked_cells"]:
		blocked[cell] = true
	for y: int in range(1, grid.y + 1):
		for x: int in range(1, grid.x + 1):
			var cell := Vector2i(x, y)
			if not blocked.has(cell):
				cells.append(cell)
	var companions := int(recipe.get("companions", 2))
	var spacing := int(recipe.get("spacing", 1))
	var density := float(config.get("density", 40))
	var minimum := int(config.get("minLength", 2))
	var maximum := int(config.get("maxLength", 8))
	if grid.x < 4 or grid.y < 4 or grid.x > 40 or grid.y > 40 or density < 5 or density > 95 or minimum < 2 or maximum < minimum or maximum > 100 or companions < 1 or companions > 8 or spacing < 1 or spacing > 4:
		return {"error": "Invalid placement recipe"}
	var initial_percent := density / float(companions + 1) if behavior == "parallel_flow/v1" else density
	var result: Dictionary = PLACEMENT.generate(stage, cells, initial_percent, 0, minimum, maximum, seed_value, {"uniformity": config.get("uniformity", 0)})
	if not result.get("error", "").is_empty():
		return result
	var board: Dictionary = result["stage"]
	var relations: Array = []
	if behavior == "parallel_flow/v1":
		var allowed: Dictionary = {}
		for cell: Vector2i in cells:
			allowed[cell] = true
		var occupied: Dictionary = blocked.duplicate()
		for arrow: Dictionary in board["arrows"]:
			for cell: Vector2i in arrow["cells"]:
				occupied[cell] = true
		var originals: Array = board["arrows"].duplicate(true)
		var goal := roundi(cells.size() * density / 100.0)
		var used := occupied.size() - blocked.size()
		var serial: int = board["arrows"].size() + 1
		for original: Dictionary in originals:
			var shape: Array = original["cells"]
			var first_step: Vector2i = shape[1] - shape[0]
			var perpendicular := Vector2i(-first_step.y, first_step.x)
			for index: int in range(1, companions + 1):
				if used + shape.size() > goal:
					break
				var offset := perpendicular * spacing * index
				var translated: Array = PLACEMENT.translate_flow(shape, offset, allowed, occupied)
				if translated.is_empty():
					continue
				var arrow: Dictionary = original.duplicate(true)
				arrow["id"] = "LAB-C-%d" % serial
				serial += 1
				arrow["cells"] = translated
				arrow["head_cell"] = original["head_cell"] + offset
				board["arrows"].append(arrow)
				var candidate_analysis: Dictionary = ANALYZER.analyze(board["arrows"], grid)
				if not candidate_analysis.get("has_complete_solution", false):
					board["arrows"].pop_back()
					continue
				for cell: Vector2i in translated:
					occupied[cell] = true
				used += translated.size()
				relations.append({"reference": original["id"], "companion": arrow["id"], "offset": [offset.x, offset.y]})
		var free := cells.size() - used
		if free > 0 and goal > used:
			var percent := 100.0 * float(goal - used) / float(free)
			var filled: Dictionary = PLACEMENT.generate(board, cells, percent, 0, minimum, maximum, seed_value + 1, {"uniformity": config.get("uniformity", 0)})
			if filled.get("error", "").is_empty():
				board = filled["stage"]
	var validation: Dictionary = VALIDATOR.validate_stage(board, VALIDATOR.AUTHORING_MIN_ARROW_LENGTH)
	if not validation["errors"].is_empty():
		return {"error": "Invalid generated stage: %s" % str(validation["errors"])}
	var analysis: Dictionary = ANALYZER.analyze(board["arrows"], grid)
	if not analysis.get("has_complete_solution", false):
		return {"error": "Generated board is not solvable", "stage": board, "relations": relations, "seed": seed_value}
	var actual_occupied: int = 0
	for arrow: Dictionary in board["arrows"]:
		actual_occupied += arrow["cells"].size()
	var target_occupied := roundi(cells.size() * density / 100.0)
	return {"error": "", "stage": board, "relations": relations, "seed": seed_value, "analysis": analysis, "behavior": behavior, "status": "success" if actual_occupied >= target_occupied else "partial", "actual_occupied": actual_occupied, "target_occupied": target_occupied, "component_seeds": {"primary": seed_value, "remaining": seed_value + 1 if behavior == "parallel_flow/v1" else null}}
